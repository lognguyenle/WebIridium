import { useState } from "react";
import { getVerboseError } from "@/features/chat/errorUtils";
import {
  executeHarnessTurn,
  type ConfirmationRequest,
  type CommittedActionRecord,
  simulationTools,
  assembleAgentSystemPrompt,
} from "@/features/chat/harness";
import type { Message } from "./types";

export interface UseChatEngineOptions {
  model: string;
  openAiApiKey: string | null;
  claudeApiKey: string | null;
  isClaude: boolean;
  systemPrompt: string;
  confirmToolActions: boolean;
  toolContext: Parameters<typeof assembleAgentSystemPrompt>[0];
  onSaveConversation: (messages: Message[]) => void;
}

export const useChatEngine = ({
  model,
  openAiApiKey,
  claudeApiKey,
  isClaude,
  systemPrompt,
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

    const actionRecord: CommittedActionRecord = {
      id: request.id || `action-${Date.now()}`,
      toolName: request.toolName,
      arguments: request.arguments,
      description: request.description,
      changes: request.changes,
      consequences: request.consequences,
      status: approved ? "committed" : "discarded",
      timestamp: Date.now(),
      revertData: request.revertData,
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

    resolve(approved);
    setPendingConfirmation(null);
  };

  const handleRevertAction = async (messageId: string, actionId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg || !msg.committedActions) return;
    const action = msg.committedActions.find((a) => a.id === actionId);
    if (!action || !action.revertData) return;

    const tool = simulationTools.find((t) => t.name === action.toolName);
    if (!tool || !tool.revert) return;

    setRevertingActionId(actionId);
    try {
      await tool.revert(action.revertData, toolContext);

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

    const tool = simulationTools.find((t) => t.name === action.toolName);
    if (!tool) return;

    setRevertingActionId(actionId);
    try {
      await tool.execute(action.arguments, toolContext);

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

    if (isClaude && !claudeApiKey) return;
    if (!isClaude && !openAiApiKey) return;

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
        openAiApiKey,
        claudeApiKey,
        context: toolContext,
        messages: newMessages
          .filter((m) => !m.thinking)
          .map((m) => ({ role: m.role, text: m.text })),
        promptOptions: {
          userSystemPrompt: systemPrompt,
          includeModelContext: true,
        },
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

          const existingActionIds = new Set(
            (m.committedActions || []).map((a) => a.id),
          );

          const autoCommittedActions: CommittedActionRecord[] = (
            harnessResult.executedTools || []
          )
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
            }));

          const allCommittedActions = [
            ...(m.committedActions || []),
            ...autoCommittedActions,
          ];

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
      setMessages((prev) => {
        const errorTimestamp = Date.now();
        const finalized = prev.map((m) =>
          m.id === placeholderId
            ? {
                ...m,
                text: getVerboseError(err),
                thinking: false,
                isError: true,
                timestamp: errorTimestamp,
                debugInfo: {
                  provider: isClaude
                    ? ("anthropic" as const)
                    : ("openai" as const),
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
              }
            : m,
        );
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
