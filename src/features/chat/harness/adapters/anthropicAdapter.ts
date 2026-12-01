/**
 * Anthropic Claude adapter with native Tool Use support.
 */

import { type AgentTool, type ToolCall, type TokenUsage } from "../types";
import {
  isEventStream,
  parseEventJson,
  readServerSentEvents,
} from "./streaming";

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

interface StreamBlock {
  type: string;
  text?: string;
  thinking?: string;
  signature?: string;
  id?: string;
  name?: string;
  input?: Record<string, any>;
  [key: string]: unknown;
}

interface AnthropicStreamEvent {
  type?: string;
  index?: number;
  message?: AnthropicResponsePayload;
  content_block?: StreamBlock;
  delta?: {
    type?: string;
    text?: string;
    partial_json?: string;
    thinking?: string;
    signature?: string;
    stop_reason?: string;
  };
  usage?: AnthropicResponsePayload["usage"];
  error?: { message?: string };
}

/**
 * Rebuilds a full Messages API response from its event stream. Text deltas go
 * to `onTextDelta` as they arrive; tool inputs arrive as partial JSON and are
 * parsed once their block ends. Other block types (e.g. thinking) keep their
 * accumulated fields so they can be re-sent unchanged next round.
 */
const readAnthropicStream = async (
  resp: Response,
  onTextDelta: (delta: string) => void,
): Promise<AnthropicResponsePayload> => {
  const message: AnthropicResponsePayload = { content: [] };
  const blocks: StreamBlock[] = [];
  const partialJson: Record<number, string> = {};

  await readServerSentEvents(resp, ({ data }) => {
    const event = parseEventJson<AnthropicStreamEvent>("Anthropic", data);
    const index = event.index ?? -1;
    switch (event.type) {
      case "message_start": {
        const m = event.message ?? {};
        message.id = m.id;
        message.model = m.model;
        message.role = m.role;
        message.usage = { ...(m.usage ?? {}) };
        break;
      }
      case "content_block_start": {
        if (!event.content_block) break;
        const block: StreamBlock = { ...event.content_block };
        if (block.type === "tool_use") {
          partialJson[index] = "";
        }
        blocks[index] = block;
        break;
      }
      case "content_block_delta": {
        const block = blocks[index];
        const delta = event.delta ?? {};
        if (!block) break;
        if (delta.type === "text_delta" && typeof delta.text === "string") {
          block.text = (block.text ?? "") + delta.text;
          onTextDelta(delta.text);
        } else if (delta.type === "input_json_delta") {
          partialJson[index] =
            (partialJson[index] ?? "") + (delta.partial_json ?? "");
        } else if (delta.type === "thinking_delta") {
          block.thinking = (block.thinking ?? "") + (delta.thinking ?? "");
        } else if (delta.type === "signature_delta") {
          block.signature = delta.signature;
        }
        break;
      }
      case "content_block_stop": {
        const block = blocks[index];
        if (block?.type === "tool_use") {
          const json = partialJson[index] ?? "";
          try {
            block.input = json ? (JSON.parse(json) as Record<string, any>) : {};
          } catch {
            // Incomplete JSON (e.g. cut off by max_tokens); the turn is
            // flagged truncated, so this call is never executed.
            block.input = {};
          }
        }
        break;
      }
      case "message_delta": {
        if (event.delta?.stop_reason) {
          message.stop_reason = event.delta.stop_reason;
        }
        if (event.usage) {
          message.usage = { ...(message.usage ?? {}), ...event.usage };
        }
        break;
      }
      case "error":
        throw new Error(
          `Anthropic error (stream): ${event.error?.message ?? "unknown error"}`,
        );
      default:
        break;
    }
  });

  message.content = blocks.filter(
    Boolean,
  ) as AnthropicResponsePayload["content"];
  return message;
};

export const callAnthropicApi = async (params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: AnthropicExecutionTurn[];
  tools?: AgentTool[];
  maxTokens?: number;
  /** When set, the response is streamed and each text delta is passed here. */
  onTextDelta?: (delta: string) => void;
  signal?: AbortSignal;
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

  if (params.onTextDelta) {
    payload.stream = true;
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
    ...(params.signal ? { signal: params.signal } : {}),
  });

  if (!resp.ok) {
    const errorBody = await resp.text();
    throw new Error(`Anthropic error (${resp.status}): ${errorBody}`);
  }

  const data =
    params.onTextDelta && isEventStream(resp)
      ? await readAnthropicStream(resp, params.onTextDelta)
      : ((await resp.json()) as AnthropicResponsePayload);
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
