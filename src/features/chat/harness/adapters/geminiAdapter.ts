/**
 * Google Gemini adapter (Gemini Developer API, POST models/MODEL:generateContent)
 * with native function calling.
 *
 * Conversation turns use roles "user" / "model". Function results go back as
 * `functionResponse` parts in a "user" turn, and the model's previous turn is
 * re-sent exactly as received so any `thoughtSignature` fields are preserved
 * (newer Gemini models reject turns whose thought signatures were dropped).
 */

import { type AgentTool, type ToolCall, type TokenUsage } from "../types";

export const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta";

/**
 * Output budget per call. Gemini counts thinking tokens toward the output
 * limit, and full-model rewrites are emitted as function arguments.
 */
export const GEMINI_DEFAULT_MAX_OUTPUT_TOKENS = 16384;

export interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
    id?: string;
  };
  [key: string]: unknown;
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: { role?: string; parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
    toolUsePromptTokenCount?: number;
    totalTokenCount?: number;
  };
  modelVersion?: string;
  responseId?: string;
}

export interface GeminiToolCall extends ToolCall {
  /** Whether Gemini supplied the id (only then is it echoed back). */
  hasProviderId: boolean;
}

export interface GeminiCallResult {
  text: string;
  toolCalls: GeminiToolCall[];
  /** The model turn to append to history verbatim (keeps thought signatures). */
  rawContent: GeminiContent;
  usage?: TokenUsage;
  timestamp: number;
  model?: string;
  /** True when the reply hit maxOutputTokens (function args may be incomplete). */
  truncated: boolean;
  finishReason?: string;
}

export const callGeminiApi = async (params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  contents: GeminiContent[];
  tools?: AgentTool[];
  maxOutputTokens?: number;
}): Promise<GeminiCallResult> => {
  const payload: Record<string, unknown> = {
    contents: params.contents,
    generationConfig: {
      maxOutputTokens:
        params.maxOutputTokens ?? GEMINI_DEFAULT_MAX_OUTPUT_TOKENS,
    },
  };

  if (params.systemPrompt) {
    payload.systemInstruction = { parts: [{ text: params.systemPrompt }] };
  }

  if (params.tools && params.tools.length > 0) {
    payload.tools = [
      {
        functionDeclarations: params.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          // Our tool schemas are plain JSON Schema
          parametersJsonSchema: tool.parameters,
        })),
      },
    ];
  }

  const resp = await fetch(
    `${GEMINI_API_BASE}/models/${encodeURIComponent(params.model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify(payload),
    },
  );

  if (!resp.ok) {
    const errorBody = await resp.text();
    throw new Error(`Gemini error (${resp.status}): ${errorBody}`);
  }

  const data = (await resp.json()) as GeminiGenerateContentResponse;
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];

  const text = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text as string)
    .join("")
    .trim();

  const toolCalls: GeminiToolCall[] = [];
  parts.forEach((p, i) => {
    if (p.functionCall?.name) {
      toolCalls.push({
        id: p.functionCall.id || `gemini_call_${Date.now()}_${i}`,
        hasProviderId: Boolean(p.functionCall.id),
        name: p.functionCall.name,
        arguments: p.functionCall.args ?? {},
      });
    }
  });

  let timestamp = Date.now();
  const dateHeader = resp.headers?.get?.("date");
  if (dateHeader) {
    const parsed = Date.parse(dateHeader);
    if (!isNaN(parsed)) {
      timestamp = parsed;
    }
  }

  const meta = data.usageMetadata;
  const promptTokens =
    (meta?.promptTokenCount ?? 0) + (meta?.toolUsePromptTokenCount ?? 0);
  const reasoningTokens = meta?.thoughtsTokenCount;
  // Thinking tokens are billed as output
  const completionTokens =
    (meta?.candidatesTokenCount ?? 0) + (reasoningTokens ?? 0);
  const usage: TokenUsage | undefined = meta
    ? {
        promptTokens,
        completionTokens,
        totalTokens: meta.totalTokenCount ?? promptTokens + completionTokens,
        ...(meta.cachedContentTokenCount
          ? { cachedTokens: meta.cachedContentTokenCount }
          : {}),
        ...(reasoningTokens ? { reasoningTokens } : {}),
      }
    : undefined;

  return {
    text,
    toolCalls,
    rawContent: { role: "model", parts },
    usage,
    timestamp,
    model: data.modelVersion || params.model,
    truncated: candidate?.finishReason === "MAX_TOKENS",
    finishReason: candidate?.finishReason,
  };
};
