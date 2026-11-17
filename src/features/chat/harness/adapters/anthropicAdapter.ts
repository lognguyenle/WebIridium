/**
 * Anthropic Claude adapter with native Tool Use support.
 */

import { type AgentTool, type ToolCall, type TokenUsage } from "../types";

export interface AnthropicExecutionTurn {
  role: "user" | "assistant";
  content: unknown;
}

export interface AnthropicResponsePayload {
  id?: string;
  type?: string;
  role?: string;
  model?: string;
  content?: Array<{
    type: "text" | "tool_use";
    text?: string;
    id?: string;
    name?: string;
    input?: Record<string, any>;
  }>;
  stop_reason?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
}

export interface AnthropicCallResult {
  text: string;
  toolCalls: ToolCall[];
  rawContent: unknown;
  usage?: TokenUsage;
  timestamp: number;
  model?: string;
  /** True when the reply was cut off by max_tokens (tool inputs may be incomplete). */
  truncated: boolean;
}

/**
 * Output budget per call. Full-model rewrites via update_antimony_model are
 * emitted as tool input, so this must comfortably exceed a typical model file.
 */
export const ANTHROPIC_DEFAULT_MAX_TOKENS = 8192;

export const callAnthropicApi = async (params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: AnthropicExecutionTurn[];
  tools?: AgentTool[];
  maxTokens?: number;
}): Promise<AnthropicCallResult> => {
  const anthropicTools = params.tools?.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters,
  }));

  // Prompt caching. Render order is tools -> system -> messages.
  // - The marker on the system block caches tools + system, which stay the
  //   same for every round of a turn (and across turns while the model code
  //   is unchanged).
  // - Top-level automatic caching moves a breakpoint to the end of the
  //   conversation, so each tool round reads the previous round's prefix.
  // Prefixes below the model's minimum simply aren't cached (no error).
  const payload: Record<string, any> = {
    model: params.model,
    system: params.systemPrompt
      ? [
          {
            type: "text",
            text: params.systemPrompt,
            cache_control: { type: "ephemeral" },
          },
        ]
      : undefined,
    messages: params.messages,
    max_tokens: params.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS,
    cache_control: { type: "ephemeral" },
  };

  if (anthropicTools && anthropicTools.length > 0) {
    payload.tools = anthropicTools;
  }

  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errorBody = await resp.text();
    throw new Error(`Anthropic error (${resp.status}): ${errorBody}`);
  }

  const data = (await resp.json()) as AnthropicResponsePayload;
  const contentBlocks = data.content ?? [];

  const textBlocks = contentBlocks
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string);

  const toolUseBlocks = contentBlocks.filter(
    (b) =>
      b.type === "tool_use" &&
      typeof b.id === "string" &&
      typeof b.name === "string",
  );

  const toolCalls: ToolCall[] = toolUseBlocks.map((b) => ({
    id: b.id!,
    name: b.name!,
    arguments: b.input ?? {},
  }));

  let timestamp = Date.now();
  const dateHeader = resp.headers?.get?.("date");
  if (dateHeader) {
    const parsed = Date.parse(dateHeader);
    if (!isNaN(parsed)) {
      timestamp = parsed;
    }
  }

  const rawInput = data.usage?.input_tokens ?? 0;
  const cacheRead = data.usage?.cache_read_input_tokens ?? 0;
  const cacheCreate = data.usage?.cache_creation_input_tokens ?? 0;
  const promptTokens = rawInput + cacheRead + cacheCreate;
  const completionTokens = data.usage?.output_tokens ?? 0;
  const totalTokens = promptTokens + completionTokens;
  const cachedTokens = cacheRead > 0 ? cacheRead : undefined;

  const usage: TokenUsage | undefined = data.usage
    ? {
        promptTokens,
        completionTokens,
        totalTokens,
        ...(cachedTokens !== undefined ? { cachedTokens } : {}),
      }
    : undefined;

  return {
    text: textBlocks.join("\n\n").trim(),
    toolCalls,
    rawContent: contentBlocks,
    usage,
    timestamp,
    model: data.model || params.model,
    truncated: data.stop_reason === "max_tokens",
  };
};
