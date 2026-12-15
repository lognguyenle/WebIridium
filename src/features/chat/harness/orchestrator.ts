/**
 * Main Harness Orchestrator for WebIridium Agent.
 * Coordinates dynamic prompt assembly, multi-provider dispatch, multi-turn tool execution loop,
 * and human-in-the-loop action confirmation.
 *
 * The tool loop is provider-neutral: each provider only supplies a session that
 * knows how to call its API and how to append a turn + tool results to its own
 * history format.
 */

import { getDefaultStore } from "jotai";
import {
  type AgentTool,
  type ExecutedToolRecord,
  type HarnessResponse,
  type HarnessProgressUpdate,
  type ConfirmationRequest,
  type ToolContext,
  type ToolCall,
  type ToolExecutionResult,
  type AgentTurnDebug,
  type AgentDebugInfo,
  type TokenUsage,
} from "./types";
import { simulationTools } from "./tools/simulationTools";
import {
  assembleAgentSystemPrompt,
  type PromptAssemblyOptions,
} from "./context/promptAssembler";
import { formatCurrentApplicationState } from "./context/stateSnapshot";
import {
  callAnthropicApi,
  type AnthropicExecutionTurn,
} from "./adapters/anthropicAdapter";
import {
  callOpenAiApi,
  type OpenAiResponseInputItem,
  type OpenAiResponseInputMessage,
  type OpenAiResponseOutputItem,
} from "./adapters/openAiAdapter";
import {
  callGeminiApi,
  type GeminiContent,
  type GeminiToolCall,
} from "./adapters/geminiAdapter";
import { DEFAULT_AGENT_ROUNDS, getModelProvider } from "@/globals/chat";
import { activeProjectFileAtom } from "@/globals/project";
import { toolProgressLabel } from "./tools/toolLabels";

export interface OrchestratorParams {
  model: string;
  openAiApiKey?: string | null;
  claudeApiKey?: string | null;
  geminiApiKey?: string | null;
  messages: Array<{ role: "user" | "llm"; text: string }>;
  promptOptions?: PromptAssemblyOptions;
  tools?: AgentTool[];
  context?: ToolContext;
  /**
   * Most model rounds this reply may take (default DEFAULT_AGENT_ROUNDS).
   * Infinity = no limit.
   */
  maxTurns?: number;
  /**
   * Per-response output token limit for each provider; only the one matching
   * the selected model is used. Omit / null to use that adapter's default.
   */
  maxOutputTokens?: Partial<Record<AgentDebugInfo["provider"], number | null>>;
  requireConfirmation?: boolean;
  onProgress?: (progress: HarnessProgressUpdate) => void;
  onConfirmAction?: (request: ConfirmationRequest) => Promise<boolean>;
  /**
   * When set, replies are streamed. Called with the full reply text so far
   * (all rounds joined) every time new text arrives.
   */
  onReplyText?: (text: string) => void;
  /** Aborting stops the turn: the current stream ends and no further tools run. */
  signal?: AbortSignal;
}

/**
 * Thrown when a turn fails (e.g. an API error on round 3) AFTER some tools
 * already ran. `partial` carries those executed tools (with revert data) so the
 * UI can still show action cards and offer rollback for changes already applied.
 */
export class HarnessTurnError extends Error {
  readonly partial: HarnessResponse;
  readonly originalError: unknown;

  constructor(cause: unknown, partial: HarnessResponse) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = "HarnessTurnError";
    this.originalError = cause;
    this.partial = partial;
  }
}

export const getJotaiToolContext = (
  customStore?: ReturnType<typeof getDefaultStore>,
): ToolContext => {
  const store = customStore ?? getDefaultStore();
  return {
    get: (atom) => store.get(atom),
    set: (atom, ...args) => store.set(atom, ...args),
  };
};

const aggregateUsage = (turns: AgentTurnDebug[]): TokenUsage | undefined => {
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let cachedTokens = 0;
  let reasoningTokens = 0;
  let hasUsage = false;

  for (const t of turns) {
    if (t.usage) {
      hasUsage = true;
      promptTokens += t.usage.promptTokens;
      completionTokens += t.usage.completionTokens;
      totalTokens += t.usage.totalTokens;
      if (t.usage.cachedTokens) {
        cachedTokens += t.usage.cachedTokens;
      }
      if (t.usage.reasoningTokens) {
        reasoningTokens += t.usage.reasoningTokens;
      }
    }
  }

  if (!hasUsage) return undefined;
  return {
    promptTokens,
    completionTokens,
    totalTokens,
    ...(cachedTokens > 0 ? { cachedTokens } : {}),
    ...(reasoningTokens > 0 ? { reasoningTokens } : {}),
  };
};

/** Provider response normalized for the shared loop. */
interface NormalizedTurn {
  text: string;
  toolCalls: ToolCall[];
  usage?: TokenUsage;
  timestamp: number;
  model?: string;
  truncated: boolean;
}

/** Outcome of one tool call, ready to be serialized back to the model. */
interface ToolCallOutcome {
  call: ToolCall;
  output: ToolExecutionResult;
  isError: boolean;
}

export const SKIPPED_AFTER_FAILURE = "SKIPPED_AFTER_FAILURE";

/** Result for a call that was not run because an earlier call in the same reply failed. */
const skippedAfterFailure = (failed: {
  name: string;
  error: string;
}): ToolExecutionResult => ({
  success: false,
  error: SKIPPED_AFTER_FAILURE,
  message: `Not executed: the earlier call '${failed.name}' in this reply failed (${failed.error}), so the remaining calls were skipped and nothing was changed by this one. Review that failure, then call the tools you still need again.`,
});

export const CANCELLED_BY_USER = "CANCELLED_BY_USER";

const cancelledByUser = (): ToolExecutionResult => ({
  success: false,
  error: CANCELLED_BY_USER,
  message: "Not executed: the user stopped the response.",
});

/** Joins each round's reply text into one message. */
const joinRoundTexts = (texts: string[]): string =>
  texts
    .map((t) => t.trim())
    .filter(Boolean)
    .join("\n\n");

interface CallModelOptions {
  onTextDelta?: (delta: string) => void;
  signal?: AbortSignal;
}

interface ProviderSession {
  provider: AgentDebugInfo["provider"];
  callModel: (options: CallModelOptions) => Promise<NormalizedTurn>;
  appendTurn: (turn: NormalizedTurn, outcomes: ToolCallOutcome[]) => void;
}

const attachLiveState = (text: string, context: ToolContext): string =>
  `${text}\n\n[LIVE APPLICATION STATE AT TIME OF REQUEST]:\n${formatCurrentApplicationState(context)}`;

/** A usable positive integer limit, or undefined to fall back to the adapter default. */
const resolveMaxOutputTokens = (
  value: number | null | undefined,
): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : undefined;

/**
 * Reply used when the model ends without any text: says honestly how many
 * actions succeeded, instead of always claiming success.
 */
const describeToolOutcomes = (executedTools: ExecutedToolRecord[]): string => {
  if (executedTools.length === 0) return "(no response)";
  const succeeded = executedTools.filter(
    (t) => t.result && t.result.success !== false,
  ).length;
  if (succeeded === executedTools.length) {
    return "Actions executed successfully.";
  }
  if (succeeded === 0) {
    return "No actions were completed. Every attempted action failed or was declined; see the action details for why.";
  }
  return `${succeeded} of ${executedTools.length} actions completed; the rest failed or were declined. See the action details for why.`;
};

const createAnthropicSession = (
  params: OrchestratorParams,
  apiKey: string,
  systemPrompt: string,
  tools: AgentTool[],
  context: ToolContext,
): ProviderSession => {
  const messages: AnthropicExecutionTurn[] = params.messages.map((m) => ({
    role: m.role === "llm" ? "assistant" : "user",
    content: m.text,
  }));

  // Attach verified ground-truth live workbench state to the latest user request turn
  const lastUserIdx = messages.findLastIndex((m) => m.role === "user");
  if (lastUserIdx !== -1) {
    messages[lastUserIdx] = {
      ...messages[lastUserIdx],
      content: attachLiveState(String(messages[lastUserIdx].content), context),
    };
  }

  let lastRawContent: unknown = [];

  return {
    provider: "anthropic",
    callModel: async ({ onTextDelta, signal }) => {
      const turn = await callAnthropicApi({
        apiKey,
        model: params.model,
        systemPrompt,
        messages,
        tools,
        maxTokens: resolveMaxOutputTokens(params.maxOutputTokens?.anthropic),
        onTextDelta,
        signal,
      });
      lastRawContent = turn.rawContent;
      return turn;
    },
    appendTurn: (_turn, outcomes) => {
      messages.push(
        { role: "assistant", content: lastRawContent },
        {
          role: "user",
          content: outcomes.map((o) => ({
            type: "tool_result",
            tool_use_id: o.call.id,
            content: JSON.stringify(o.output),
            ...(o.isError ? { is_error: true } : {}),
          })),
        },
      );
    },
  };
};

const createOpenAiSession = (
  params: OrchestratorParams,
  apiKey: string,
  systemPrompt: string,
  tools: AgentTool[],
  context: ToolContext,
): ProviderSession => {
  const input: OpenAiResponseInputItem[] = params.messages.map((m) => ({
    role: m.role === "llm" ? "assistant" : "user",
    content: m.text,
  }));

  // Attach verified ground-truth live workbench state to the latest user request turn
  const lastUserIdx = input.findLastIndex(
    (item) =>
      Boolean(item) &&
      typeof item === "object" &&
      "role" in item &&
      item.role === "user",
  );
  if (lastUserIdx !== -1) {
    const currentItem = input[lastUserIdx] as OpenAiResponseInputMessage;
    const existingContent =
      typeof currentItem.content === "string"
        ? currentItem.content
        : Array.isArray(currentItem.content)
          ? currentItem.content.map((c) => c.text || "").join("\n")
          : "";
    input[lastUserIdx] = {
      ...currentItem,
      content: attachLiveState(existingContent, context),
    };
  }

  let lastRawOutputItems: OpenAiResponseOutputItem[] = [];

  return {
    provider: "openai",
    callModel: async ({ onTextDelta, signal }) => {
      const turn = await callOpenAiApi({
        apiKey,
        model: params.model,
        instructions: systemPrompt,
        input,
        tools,
        maxOutputTokens: resolveMaxOutputTokens(params.maxOutputTokens?.openai),
        onTextDelta,
        signal,
      });
      lastRawOutputItems = turn.rawOutputItems;
      return turn;
    },
    appendTurn: (turn, outcomes) => {
      if (lastRawOutputItems.length > 0) {
        input.push(...lastRawOutputItems);
      } else {
        if (turn.text) {
          input.push({ role: "assistant", content: turn.text });
        }
        for (const c of turn.toolCalls) {
          input.push({
            type: "function_call",
            id: c.id,
            call_id: c.id,
            name: c.name,
            arguments: JSON.stringify(c.arguments),
          });
        }
      }
      for (const o of outcomes) {
        input.push({
          type: "function_call_output",
          call_id: o.call.id,
          output: JSON.stringify(o.output),
        });
      }
    },
  };
};

const createGeminiSession = (
  params: OrchestratorParams,
  apiKey: string,
  systemPrompt: string,
  tools: AgentTool[],
  context: ToolContext,
): ProviderSession => {
  const contents: GeminiContent[] = params.messages.map((m) => ({
    role: m.role === "llm" ? "model" : "user",
    parts: [{ text: m.text }],
  }));

  // Attach verified ground-truth live workbench state to the latest user request turn
  const lastUserIdx = contents.findLastIndex((c) => c.role === "user");
  if (lastUserIdx !== -1) {
    const existingText = contents[lastUserIdx].parts
      .map((p) => p.text ?? "")
      .join("");
    contents[lastUserIdx] = {
      role: "user",
      parts: [{ text: attachLiveState(existingText, context) }],
    };
  }

  let lastRawContent: GeminiContent | null = null;
  let lastToolCalls: GeminiToolCall[] = [];

  return {
    provider: "google",
    callModel: async ({ onTextDelta, signal }) => {
      const turn = await callGeminiApi({
        apiKey,
        model: params.model,
        systemPrompt,
        contents,
        tools,
        maxOutputTokens: resolveMaxOutputTokens(params.maxOutputTokens?.google),
        onTextDelta,
        signal,
      });
      lastRawContent = turn.rawContent;
      lastToolCalls = turn.toolCalls;
      return turn;
    },
    appendTurn: (_turn, outcomes) => {
      // Re-send the model turn verbatim so thought signatures are preserved
      if (lastRawContent) contents.push(lastRawContent);
      contents.push({
        role: "user",
        parts: outcomes.map((o) => {
          const original = lastToolCalls.find((c) => c.id === o.call.id);
          return {
            functionResponse: {
              name: o.call.name,
              response: { ...o.output },
              ...(original?.hasProviderId ? { id: o.call.id } : {}),
            },
          };
        }),
      });
    },
  };
};

export const executeHarnessTurn = async (
  params: OrchestratorParams,
): Promise<HarnessResponse> => {
  const startTime = Date.now();
  const context = params.context ?? getJotaiToolContext();
  const tools = params.tools ?? simulationTools;

  // Same lookup the UI uses, so the key it checks is the key sent here
  const provider = getModelProvider(params.model);

  // Assemble dynamic contextual system prompt
  const systemPrompt = assembleAgentSystemPrompt(context, params.promptOptions);

  let session: ProviderSession;
  if (provider === "anthropic") {
    if (!params.claudeApiKey) {
      throw new Error(
        "Anthropic API key is missing. Please set it in Settings.",
      );
    }
    session = createAnthropicSession(
      params,
      params.claudeApiKey,
      systemPrompt,
      tools,
      context,
    );
  } else if (provider === "google") {
    if (!params.geminiApiKey) {
      throw new Error("Gemini API key is missing. Please set it in Settings.");
    }
    session = createGeminiSession(
      params,
      params.geminiApiKey,
      systemPrompt,
      tools,
      context,
    );
  } else {
    // OpenAI Provider via Responses API (POST /v1/responses)
    if (!params.openAiApiKey) {
      throw new Error("OpenAI API key is missing. Please set it in Settings.");
    }
    session = createOpenAiSession(
      params,
      params.openAiApiKey,
      systemPrompt,
      tools,
      context,
    );
  }

  const executedTools: ExecutedToolRecord[] = [];
  const turnDebugs: AgentTurnDebug[] = [];
  const maxTurns = params.maxTurns ?? DEFAULT_AGENT_ROUNDS;
  let latestTimestamp = Date.now();
  let resolvedModel = params.model;
  let turnCount = 0;
  let stepCount = 0;
  // Reply text from every round, joined into one message at the end
  const roundTexts: string[] = [];
  let stopped = false;
  const isAborted = () => Boolean(params.signal?.aborted);

  const buildResponse = (): HarnessResponse => {
    const aggregatedUsage = aggregateUsage(turnDebugs);
    const joined = joinRoundTexts(roundTexts);
    return {
      reply: joined || (stopped ? "" : describeToolOutcomes(executedTools)),
      ...(stopped ? { stopped: true } : {}),
      executedTools,
      timestamp: latestTimestamp,
      usage: aggregatedUsage,
      model: resolvedModel,
      debugInfo: {
        provider: session.provider,
        model: resolvedModel,
        systemPrompt,
        initialMessages: params.messages,
        totalTurns: turnCount,
        totalSteps: stepCount,
        timestamp: latestTimestamp,
        durationMs: Date.now() - startTime,
        usage: aggregatedUsage,
        turns: turnDebugs,
      },
    };
  };

  const runToolCall = async (
    call: ToolCall,
    turn: NormalizedTurn,
  ): Promise<{ outcome: ToolCallOutcome; record: ExecutedToolRecord }> => {
    const baseRecord = {
      id: call.id,
      name: call.name,
      arguments: call.arguments,
      turn: turnCount,
      step: stepCount,
    };
    const reject = (
      output: ToolExecutionResult,
      extra: Partial<ExecutedToolRecord> = {},
    ) => ({
      outcome: { call, output, isError: true },
      record: { ...baseRecord, ...extra, result: output },
    });

    const toolDef = tools.find((t) => t.name === call.name);

    // Every tool call MUST get a result, otherwise both providers reject the
    // next request (orphaned tool_use / function_call).
    if (!toolDef) {
      return reject({
        success: false,
        message: `Unknown tool '${call.name}'. Available tools: [${tools.map((t) => t.name).join(", ")}].`,
        error: "UNKNOWN_TOOL",
      });
    }

    // A reply cut off by the output limit can carry incomplete arguments
    // (e.g. a half-written model file), so never act on it.
    if (turn.truncated) {
      return reject({
        success: false,
        message: `Your response hit the output token limit, so the arguments for '${call.name}' may be incomplete. The call was NOT executed. Retry with a shorter response (for model edits, keep the change minimal).`,
        error: "OUTPUT_TRUNCATED",
      });
    }

    // Validate BEFORE asking the user, so they never approve a doomed action.
    const invalid = toolDef.validate?.(call.arguments, context);
    if (invalid) {
      return reject(invalid);
    }

    const changeDetails = toolDef.describeChanges
      ? toolDef.describeChanges(call.arguments, context)
      : undefined;
    const actionDescription =
      changeDetails?.summary ||
      (toolDef.describeAction
        ? toolDef.describeAction(call.arguments, context)
        : `Execute ${call.name}`);
    const revertData = toolDef.getRevertData
      ? toolDef.getRevertData(call.arguments, context)
      : undefined;
    const described = {
      description: actionDescription,
      changes: changeDetails?.changes,
      consequences: changeDetails?.consequences,
    };

    const shouldConfirm =
      params.requireConfirmation !== false &&
      toolDef.mutatesState &&
      Boolean(params.onConfirmAction);

    if (shouldConfirm && params.onConfirmAction) {
      params.onProgress?.({
        status: "confirming",
        message: `Awaiting user commitment: ${actionDescription}`,
        turn: turnCount,
        step: stepCount,
        toolName: call.name,
        arguments: call.arguments,
      });

      const approved = await params.onConfirmAction({
        id: call.id,
        toolName: call.name,
        arguments: call.arguments,
        ...described,
        revertData,
      });

      if (!approved && isAborted()) {
        // The user hit Stop while this confirmation was open
        const cancelled = cancelledByUser();
        return {
          outcome: { call, output: cancelled, isError: false },
          record: { ...baseRecord, ...described, result: cancelled },
        };
      }

      if (!approved) {
        const declineResult: ToolExecutionResult = {
          success: false,
          message: `User declined permission to execute '${call.name}': ${actionDescription}.`,
          error: "USER_DECLINED_ACTION",
        };
        return {
          outcome: { call, output: declineResult, isError: false },
          record: { ...baseRecord, ...described, result: declineResult },
        };
      }
    }

    params.onProgress?.({
      status: "executing_tool",
      message: `${toolProgressLabel(call.name)}...`,
      turn: turnCount,
      step: stepCount,
      toolName: call.name,
      arguments: call.arguments,
    });

    const projectId = context.get(activeProjectFileAtom) ?? null;
    try {
      const result = await toolDef.execute(call.arguments, context);
      if (toolDef.mutatesState && result && typeof result === "object") {
        result.verifiedPostActionState = formatCurrentApplicationState(context);
      }
      return {
        outcome: { call, output: result, isError: false },
        record: {
          ...baseRecord,
          ...described,
          result,
          revertData,
          projectId,
        },
      };
    } catch (err: unknown) {
      return reject(
        {
          success: false,
          message: `Tool execution failed: ${err instanceof Error ? err.message : String(err)}`,
          error: String(err),
        },
        described,
      );
    }
  };

  try {
    while (turnCount < maxTurns) {
      if (isAborted()) {
        stopped = true;
        break;
      }
      turnCount++;
      params.onProgress?.({
        status: turnCount === 1 ? "thinking" : "synthesizing",
        message:
          turnCount === 1
            ? "Analyzing request..."
            : `Evaluating results & planning next step (Round ${turnCount})...`,
        turn: turnCount,
      });

      const turnStart = Date.now();
      let streamedText = "";
      const onTextDelta = params.onReplyText
        ? (delta: string) => {
            streamedText += delta;
            params.onReplyText?.(joinRoundTexts([...roundTexts, streamedText]));
          }
        : undefined;

      let turn: NormalizedTurn;
      try {
        turn = await session.callModel({
          onTextDelta,
          signal: params.signal,
        });
      } catch (err: unknown) {
        if (isAborted()) {
          // Keep whatever text had streamed before the user hit Stop
          roundTexts.push(streamedText);
          stopped = true;
          break;
        }
        throw err;
      }
      const turnDurationMs = Date.now() - turnStart;
      roundTexts.push(turn.text);
      params.onReplyText?.(joinRoundTexts(roundTexts));
      latestTimestamp = turn.timestamp;
      if (turn.model) {
        resolvedModel = turn.model;
      }

      // Run calls in order until one fails (error, rejected input, or user
      // decline). The rest of the batch is skipped so nothing acts on a state
      // the model did not expect; the model sees the failure and decides what
      // to do next. Every call still gets a result, as the APIs require.
      const turnExecutedTools: ExecutedToolRecord[] = [];
      const outcomes: ToolCallOutcome[] = [];
      let failedCall: { name: string; error: string } | null = null;
      for (const call of turn.toolCalls) {
        stepCount++;
        if (isAborted()) {
          const cancelled = cancelledByUser();
          const record: ExecutedToolRecord = {
            id: call.id,
            name: call.name,
            arguments: call.arguments,
            result: cancelled,
            turn: turnCount,
            step: stepCount,
          };
          executedTools.push(record);
          turnExecutedTools.push(record);
          outcomes.push({ call, output: cancelled, isError: false });
          continue;
        }
        if (failedCall) {
          const skipped = skippedAfterFailure(failedCall);
          const record: ExecutedToolRecord = {
            id: call.id,
            name: call.name,
            arguments: call.arguments,
            result: skipped,
            turn: turnCount,
            step: stepCount,
          };
          executedTools.push(record);
          turnExecutedTools.push(record);
          outcomes.push({ call, output: skipped, isError: false });
          continue;
        }

        const { outcome, record } = await runToolCall(call, turn);
        executedTools.push(record);
        turnExecutedTools.push(record);
        outcomes.push(outcome);
        if (outcome.output?.success === false) {
          failedCall = {
            name: call.name,
            error: outcome.output.error || "FAILED",
          };
        }
      }

      turnDebugs.push({
        turn: turnCount,
        timestamp: turn.timestamp,
        durationMs: turnDurationMs,
        model: turn.model || resolvedModel,
        usage: turn.usage,
        modelResponse: {
          text: turn.text,
          toolCalls: turn.toolCalls,
        },
        toolExecutions: turnExecutedTools,
      });

      if (turn.toolCalls.length === 0) {
        break;
      }

      if (isAborted()) {
        stopped = true;
        break;
      }

      // Feed tool observations back to the model for the next turn
      session.appendTurn(turn, outcomes);
    }
  } catch (err: unknown) {
    // Tools that already ran changed app state; hand them back so the UI can
    // still render action cards with rollback.
    if (executedTools.length > 0) {
      throw new HarnessTurnError(err, buildResponse());
    }
    throw err;
  }

  return buildResponse();
};
