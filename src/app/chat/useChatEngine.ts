import { useState } from "react";
import { getVerboseError } from "@/features/chat/errorUtils";
import {
  executeHarnessTurn,
  HarnessTurnError,
  type ConfirmationRequest,
  type CommittedActionRecord,
  type ExecutedToolRecord,
  type OrchestratorParams,
  simulationTools,
  assembleAgentSystemPrompt,
} from "@/features/chat/harness";
import { activeProjectFileAtom } from "@/globals/project";
import type { ProviderId } from "@/globals/chat";
import type { ApiKeys } from "./providerMeta";
import type { Message } from "./types";

/**
 * Build action cards from tools that actually ran and succeeded. Cards are
 * only created after execution, so a failed action never shows "Committed".
 */
export const toCommittedActions = (
  executedTools: ExecutedToolRecord[],
  existing: CommittedActionRecord[] = [],
): CommittedActionRecord[] => {
  const existingActionIds = new Set(existing.map((a) => a.id));
  const created = executedTools
    .filter(
      (t) =>
        !existingActionIds.has(t.id) &&
        t.result &&
        t.result.success !== false &&
        (Boolean(t.revertData) ||
          (Array.isArray(t.changes) && t.changes.length > 0)),
    )
    .map((t) => ({
      id: t.id,
      toolName: t.name,
      arguments: t.arguments,
      description: t.description || `Execute ${t.name}`,
      changes: t.changes,
      consequences: t.consequences,
      status: "committed" as const,
      timestamp: Date.now(),
      revertData: t.revertData,
      projectId: t.projectId ?? null,
    }));
  return [...existing, ...created];
};

/**
 * Revert / re-apply are only safe in the project the action was applied to.
 * Actions without a recorded project (legacy or imported) are never actionable.
 */
export const isActionInProject = (
  action: CommittedActionRecord,
  currentProjectId: string | null | undefined,
): boolean =>
  Boolean(action.projectId) &&
  Boolean(currentProjectId) &&
  action.projectId === currentProjectId;

export interface UseChatEngineOptions {
  model: string;
  /** Provider of the selected model. */
  provider: ProviderId;
  apiKeys: ApiKeys;
  systemPrompt: string;
  maxOutputTokens?: OrchestratorParams["maxOutputTokens"];
  confirmToolActions: boolean;
  toolContext: Parameters<typeof assembleAgentSystemPrompt>[0];
  onSaveConversation: (messages: Message[]) => void;
}

export const useChatEngine = ({
  model,
  provider,
  apiKeys,
  systemPrompt,
  maxOutputTokens,
  confirmToolActions,
  toolContext,
  onSaveConversation,
}: UseChatEngineOptions) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [waitingForReply, setWaitingForReply] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    request: ConfirmationRequest;
    resolve: (approved: boolean) => void;
    messageId: string;
  } | null>(null);
  const [revertingActionId, setRevertingActionId] = useState<string | null>(
    null,
  );

  const handleResolveConfirmation = (approved: boolean) => {
    if (!pendingConfirmation) return;
    const { request, resolve, messageId } = pendingConfirmation;

    // Approved actions get their card only once they have actually executed
    // (see toCommittedActions). Declined ones are recorded right away.
    if (!approved) {
      const actionRecord: CommittedActionRecord = {
        id: request.id || `action-${Date.now()}`,
        toolName: request.toolName,
        arguments: request.arguments,
        description: request.description,
        changes: request.changes,
        consequences: request.consequences,
        status: "discarded",
        timestamp: Date.now(),
      };

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                committedActions: [...(m.committedActions || []), actionRecord],
              }
            : m,
        ),
      );
    }

    resolve(approved);
    setPendingConfirmation(null);
  };

  const getCurrentProjectId = () => toolContext.get(activeProjectFileAtom);

  const handleRevertAction = async (messageId: string, actionId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg || !msg.committedActions) return;
    const action = msg.committedActions.find((a) => a.id === actionId);
    if (!action || !action.revertData) return;
    if (!isActionInProject(action, getCurrentProjectId())) return;

    const tool = simulationTools.find((t) => t.name === action.toolName);
    if (!tool || !tool.revert) return;

    setRevertingActionId(actionId);
    try {
      const result = await tool.revert(action.revertData, toolContext);
      if (result && result.success === false) {
        console.error("Failed to revert action:", result.message);
        return;
      }

      const updatedMessages = messages.map((m) =>
        m.id === messageId
          ? {
              ...m,
              committedActions: m.committedActions?.map((a) =>
                a.id === actionId ? { ...a, status: "reverted" as const } : a,
              ),
            }
          : m,
      );
      setMessages(updatedMessages);
      onSaveConversation(updatedMessages);
    } catch (err) {
      console.error("Failed to revert action:", err);
    } finally {
      setRevertingActionId(null);
    }
  };

  const handleReapplyAction = async (messageId: string, actionId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg || !msg.committedActions) return;
    const action = msg.committedActions.find((a) => a.id === actionId);
    if (!action) return;
    if (!isActionInProject(action, getCurrentProjectId())) return;

    const tool = simulationTools.find((t) => t.name === action.toolName);
    if (!tool) return;

    setRevertingActionId(actionId);
    try {
      const result = await tool.execute(action.arguments, toolContext);
      if (result && result.success === false) {
        console.error("Failed to re-apply action:", result.message);
        return;
      }

      const updatedMessages = messages.map((m) =>
        m.id === messageId
          ? {
              ...m,
              committedActions: m.committedActions?.map((a) =>
                a.id === actionId ? { ...a, status: "committed" as const } : a,
              ),
            }
          : m,
      );
      setMessages(updatedMessages);
      onSaveConversation(updatedMessages);
    } catch (err) {
      console.error("Failed to re-apply action:", err);
    } finally {
      setRevertingActionId(null);
    }
  };

  const sendMessage = async (inputText: string, onBeforeStart?: () => void) => {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    if (waitingForReply) return;

    if (!apiKeys[provider]) return;

    const now = Date.now();
    const userMsg: Message = {
      id: String(now),
      role: "user",
      text: trimmed,
      timestamp: now,
    };

    const placeholderId = `llm-pending-${Date.now()}`;
    const llmPlaceholder: Message = {
      id: placeholderId,
      role: "llm",
      text: "",
      thinking: true,
      timestamp: Date.now(),
    };

    const newMessages = [...messages, userMsg, llmPlaceholder];
    setMessages(newMessages);
    if (onBeforeStart) onBeforeStart();
    setWaitingForReply(true);

    try {
      const harnessResult = await executeHarnessTurn({
        model,
        openAiApiKey: apiKeys.openai,
        claudeApiKey: apiKeys.anthropic,
        geminiApiKey: apiKeys.google,
        context: toolContext,
        // Error bubbles are UI-only; sending them would make the model treat
        // raw API errors as things it said.
        messages: newMessages
          .filter((m) => !m.thinking && !m.isError)
          .map((m) => ({ role: m.role, text: m.text })),
        promptOptions: {
          userSystemPrompt: systemPrompt,
          includeModelContext: true,
        },
        maxOutputTokens,
        requireConfirmation: confirmToolActions,
        onConfirmAction: (request) =>
          new Promise<boolean>((resolve) => {
            setPendingConfirmation({
              request,
              resolve,
              messageId: placeholderId,
            });
          }),
        onProgress: (progress) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === placeholderId
                ? {
                    ...m,
                    statusText: progress.message,
                  }
                : m,
            ),
          );
        },
      });

      setMessages((prev) => {
        const finalized = prev.map((m) => {
          if (m.id !== placeholderId) return m;

          const allCommittedActions = toCommittedActions(
            harnessResult.executedTools || [],
            m.committedActions,
          );

          return {
            ...m,
            text: harnessResult.reply,
            thinking: false,
            timestamp: harnessResult.timestamp || Date.now(),
            executedTools: harnessResult.executedTools,
            committedActions:
              allCommittedActions.length > 0 ? allCommittedActions : undefined,
            debugInfo: harnessResult.debugInfo,
          };
        });
        onSaveConversation(finalized);
        return finalized;
      });
    } catch (err: unknown) {
      // If the turn failed after some tools already changed the app, keep
      // their action cards so those changes can still be rolled back.
      const partial = err instanceof HarnessTurnError ? err.partial : undefined;
      // A saved limit above the model's own maximum makes every request fail
      // with a 400, so point the user at the setting.
      const customLimit = maxOutputTokens?.[provider];
      const verboseError = getVerboseError(err);
      const errorText =
        verboseError +
        (customLimit && /\b400\b/.test(verboseError)
          ? `\n\nYour Max Output Tokens setting (${customLimit.toLocaleString()}) may be above this model's limit. Try resetting it in Settings.`
          : "");
      setMessages((prev) => {
        const errorTimestamp = Date.now();
        const finalized = prev.map((m) => {
          if (m.id !== placeholderId) return m;
          if (partial) {
            const allCommittedActions = toCommittedActions(
              partial.executedTools,
              m.committedActions,
            );
            return {
              ...m,
              text: `${errorText}\n\nThe request stopped partway through. Actions that already ran are listed above and can be reverted.`,
              thinking: false,
              isError: true,
              timestamp: errorTimestamp,
              executedTools: partial.executedTools,
              committedActions:
                allCommittedActions.length > 0
                  ? allCommittedActions
                  : undefined,
              debugInfo: partial.debugInfo,
            };
          }
          return {
            ...m,
            text: errorText,
            thinking: false,
            isError: true,
            timestamp: errorTimestamp,
            debugInfo: {
              provider,
              model,
              systemPrompt: assembleAgentSystemPrompt(toolContext, {
                userSystemPrompt: systemPrompt,
                includeModelContext: true,
              }),
              initialMessages: newMessages
                .filter((m) => !m.thinking)
                .map((m) => ({ role: m.role, text: m.text })),
              totalTurns: 0,
              totalSteps: 0,
              timestamp: errorTimestamp,
              turns: [],
            },
          };
        });
        onSaveConversation(finalized);
        return finalized;
      });
    } finally {
      setPendingConfirmation(null);
      setWaitingForReply(false);
    }
  };

  return {
    messages,
    setMessages,
    waitingForReply,
    pendingConfirmation,
    revertingActionId,
    handleResolveConfirmation,
    handleRevertAction,
    handleReapplyAction,
    sendMessage,
  };
};

export default useChatEngine;
