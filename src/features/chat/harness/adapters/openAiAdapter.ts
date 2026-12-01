/**
 * OpenAI adapter for the Responses API (POST /v1/responses).
 * Supports native multi-turn input items, server/stateless function calling,
 * instructions, and detailed token usage metrics.
 *
 * @see https://developers.openai.com/api/reference/resources/responses
 */

import { type AgentTool, type ToolCall, type TokenUsage } from "../types";
import {
  isEventStream,
  parseEventJson,
  readServerSentEvents,
} from "./streaming";

export interface OpenAiMessageContentPart {
  type?: string;
  text?: string;
  [key: string]: unknown;
}

export interface OpenAiResponseInputMessage {
  role: "user" | "assistant" | "system";
  content: string | OpenAiMessageContentPart[];
  [key: string]: unknown;
}

export interface OpenAiResponseFunctionCallItem {
  type: "function_call";
  id?: string;
  call_id: string;
  name: string;
  arguments: string;
  status?: string;
  [key: string]: unknown;
}

export interface OpenAiResponseFunctionCallOutputItem {
  type: "function_call_output";
  call_id: string;
  output: string;
  [key: string]: unknown;
}

export interface OpenAiResponseOutputItem {
  id?: string;
  type?: string;
  role?: string;
  status?: string;
  name?: string;
  call_id?: string;
  arguments?: string;
  content?: Array<{
    type?: string;
    text?: string;
  }>;
  [key: string]: unknown;
}

export type OpenAiResponseInputItem =
  | OpenAiResponseInputMessage
  | OpenAiResponseFunctionCallItem
  | OpenAiResponseFunctionCallOutputItem
  | OpenAiResponseOutputItem
  | Record<string, unknown>;

// Backward-compatible type alias
export type OpenAiExecutionMessage = OpenAiResponseInputItem;

export interface OpenAiResponsesApiResponse {
  id?: string;
  object?: string;
  created_at?: number;
  created?: number; // legacy fallback
  status?: string;
  incomplete_details?: { reason?: string } | null;
  model?: string;
  output?: OpenAiResponseOutputItem[];
  output_text?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
    input_tokens_details?: {
      cached_tokens?: number;
    };
    output_tokens_details?: {
      reasoning_tokens?: number;
    };
    // Legacy Chat Completion fallbacks
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: {
      cached_tokens?: number;
    };
    completion_tokens_details?: {
      reasoning_tokens?: number;
    };
  };
  // Backward compatibility with legacy mocks
  choices?: Array<{
    message?: {
      role: "assistant";
      content?: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: {
          name: string;
          arguments: string;
        };
      }>;
    };
    finish_reason?: string;
  }>;
}

// Backward-compatible type alias
export type OpenAiChatCompletionResponse = OpenAiResponsesApiResponse;

export interface OpenAiCallResult {
  text: string;
  toolCalls: ToolCall[];
  rawOutputItems: OpenAiResponseOutputItem[];
  rawMessage: {
    role: "assistant";
    content: string;
  };
  usage?: TokenUsage;
  timestamp: number;
  model?: string;
  responseId?: string;
  /** True when the response hit max_output_tokens (tool arguments may be incomplete). */
  truncated: boolean;
}

/**
 * Output budget per call. Reasoning models spend part of this on hidden
 * reasoning tokens, and full-model rewrites are emitted as tool arguments,
 * so it must be well above a typical model file.
 */
export const OPENAI_DEFAULT_MAX_OUTPUT_TOKENS = 16384;

export interface CallOpenAiParams {
  apiKey: string;
  model: string;
  instructions?: string;
  input?: OpenAiResponseInputItem[];
  // Backward compatibility if callers pass legacy messages array
  messages?: Array<{
    role: "system" | "user" | "assistant" | "tool";
    content?: string | null;
    name?: string;
    tool_call_id?: string;
    tool_calls?: Array<{
      id: string;
      type: "function";
      function: {
        name: string;
        arguments: string;
      };
    }>;
  }>;
  tools?: AgentTool[];
  maxOutputTokens?: number;
  maxTokens?: number;
  /** When set, the response is streamed and each text delta is passed here. */
  onTextDelta?: (delta: string) => void;
  signal?: AbortSignal;
}

/**
 * Reads a Responses API event stream. Text deltas go to `onTextDelta`; the
 * final `response.completed` / `response.incomplete` event carries the full
 * response object, which is parsed exactly like a non-streamed reply.
 */
const readOpenAiStream = async (
  resp: Response,
  onTextDelta: (delta: string) => void,
): Promise<OpenAiResponsesApiResponse> => {
  let finalResponse: OpenAiResponsesApiResponse | null = null;
  await readServerSentEvents(resp, ({ data }) => {
    if (data === "[DONE]") return;
    const event = parseEventJson<{
      type?: string;
      delta?: string;
      response?: OpenAiResponsesApiResponse & {
        error?: { message?: string } | null;
      };
      message?: string;
      error?: { message?: string };
    }>("OpenAI", data);
    switch (event.type) {
      case "response.output_text.delta":
        if (typeof event.delta === "string" && event.delta) {
          onTextDelta(event.delta);
        }
        break;
      case "response.completed":
      case "response.incomplete":
        finalResponse = event.response ?? null;
        break;
      case "response.failed":
        throw new Error(
          `OpenAI Responses API error (stream): ${event.response?.error?.message ?? "response failed"}`,
        );
      case "error":
        throw new Error(
          `OpenAI Responses API error (stream): ${event.message ?? event.error?.message ?? "unknown error"}`,
        );
      default:
        break;
    }
  });
  if (!finalResponse) {
    throw new Error(
      "OpenAI Responses API error (stream): stream ended without a final response",
    );
  }
  return finalResponse;
};

export const callOpenAiApi = async (
  params: CallOpenAiParams,
): Promise<OpenAiCallResult> => {
  // In the Responses API, tools use a flat structure: { type: "function", name, description, parameters }
  const openAiTools = params.tools?.map((tool) => ({
    type: "function" as const,
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));

  // Resolve instructions and input items
  let resolvedInstructions = params.instructions;
  let resolvedInput: OpenAiResponseInputItem[] = params.input
    ? [...params.input]
    : [];

  if (!params.input && params.messages) {
    resolvedInput = [];
    for (const m of params.messages) {
      if (m.role === "system") {
        if (!resolvedInstructions) {
          resolvedInstructions = m.content || "";
        }
      } else if (m.role === "tool") {
        resolvedInput.push({
          type: "function_call_output",
          call_id: m.tool_call_id || "",
          output: m.content || "",
        });
      } else {
        resolvedInput.push({
          role: m.role,
          content: m.content || "",
        });
      }
    }
  }

  const payload: Record<string, unknown> = {
    model: params.model,
    input: resolvedInput,
  };

  if (resolvedInstructions) {
    payload.instructions = resolvedInstructions;
  }

  const maxOutput =
    params.maxOutputTokens ??
    params.maxTokens ??
    OPENAI_DEFAULT_MAX_OUTPUT_TOKENS;
  payload.max_output_tokens = maxOutput;

  if (openAiTools && openAiTools.length > 0) {
    payload.tools = openAiTools;
  }

  if (params.onTextDelta) {
    payload.stream = true;
  }

  const resp = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify(payload),
    ...(params.signal ? { signal: params.signal } : {}),
  });

  if (!resp.ok) {
    const errorBody = await resp.text();
    throw new Error(
      `OpenAI Responses API error (${resp.status}): ${errorBody}`,
    );
  }

  const data =
    params.onTextDelta && isEventStream(resp)
      ? await readOpenAiStream(resp, params.onTextDelta)
      : ((await resp.json()) as OpenAiResponsesApiResponse);

  const rawOutputItems: OpenAiResponseOutputItem[] = data.output ?? [];
  const parsedToolCalls: ToolCall[] = [];

  // 1. Extract tool calls from Responses API `output` items
  for (const item of rawOutputItems) {
    if (item.type === "function_call" && item.name) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(item.arguments || "{}") as Record<
          string,
          unknown
        >;
      } catch {
        parsedArgs = { raw: item.arguments };
      }

      parsedToolCalls.push({
        id: item.call_id || item.id || `call_${Date.now()}`,
        name: item.name,
        arguments: parsedArgs,
      });
    }
  }

  // Fallback to choices[0].message.tool_calls if output was not provided in mock
  if (parsedToolCalls.length === 0 && data.choices?.[0]?.message?.tool_calls) {
    for (const call of data.choices[0].message.tool_calls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(call.function.arguments || "{}") as Record<
          string,
          unknown
        >;
      } catch {
        parsedArgs = { raw: call.function.arguments };
      }

      parsedToolCalls.push({
        id: call.id,
        name: call.function.name,
        arguments: parsedArgs,
      });
    }
  }

  // 2. Extract text from Responses API output_text or message content
  let text = "";
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    text = data.output_text.trim();
  } else {
    const textParts: string[] = [];
    for (const item of rawOutputItems) {
      if (item.type === "message" && Array.isArray(item.content)) {
        for (const c of item.content) {
          if (typeof c.text === "string" && c.text) {
            textParts.push(c.text);
          }
        }
      }
    }
    text = textParts.join("\n\n").trim();
  }

  // Fallback to choices[0].message.content if text was not in output
  if (!text && data.choices?.[0]?.message?.content) {
    text = data.choices[0].message.content.trim();
  }

  // 3. Extract timestamp (created_at is Unix seconds)
  let timestamp = Date.now();
  if (typeof data.created_at === "number" && data.created_at > 0) {
    timestamp = data.created_at * 1000;
  } else if (typeof data.created === "number" && data.created > 0) {
    timestamp = data.created * 1000;
  } else {
    const dateHeader = resp.headers?.get?.("date");
    if (dateHeader) {
      const parsed = Date.parse(dateHeader);
      if (!isNaN(parsed)) {
        timestamp = parsed;
      }
    }
  }

  // 4. Extract token usage (input_tokens / output_tokens)
  const promptTokens =
    data.usage?.input_tokens ?? data.usage?.prompt_tokens ?? 0;
  const completionTokens =
    data.usage?.output_tokens ?? data.usage?.completion_tokens ?? 0;
  const totalTokens =
    data.usage?.total_tokens ?? promptTokens + completionTokens;
  const cachedTokens =
    data.usage?.input_tokens_details?.cached_tokens ??
    data.usage?.prompt_tokens_details?.cached_tokens;
  const reasoningTokens =
    data.usage?.output_tokens_details?.reasoning_tokens ??
    data.usage?.completion_tokens_details?.reasoning_tokens;

  const usage: TokenUsage | undefined = data.usage
    ? {
        promptTokens,
        completionTokens,
        totalTokens,
        ...(cachedTokens !== undefined ? { cachedTokens } : {}),
        ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
      }
    : undefined;

  return {
    text,
    toolCalls: parsedToolCalls,
    rawOutputItems,
    rawMessage: {
      role: "assistant",
      content: text,
    },
    usage,
    timestamp,
    model: data.model || params.model,
    responseId: data.id,
    truncated:
      data.status === "incomplete" &&
      data.incomplete_details?.reason === "max_output_tokens",
  };
};
