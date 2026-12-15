import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import type {
  AgentDebugInfo,
  CommittedActionRecord,
} from "@/features/chat/harness/types";

// TODO: Put all the settings under one chat settings object

export const openAiApiKeyAtom = atomWithStorage<string | null>(
  "chat_apiKey",
  null,
);
export const claudeApiKeyAtom = atomWithStorage<string | null>(
  "chat_claudeApiKey",
  null,
);
export const geminiApiKeyAtom = atomWithStorage<string | null>(
  "chat_geminiApiKey",
  null,
);

export const DEFAULT_SYSTEM_PROMPT =
  "You are a systems biologist assistant that specializes in a biological compound and reaction modeling language named Antimony that is based off of SBML, help the user debug and analyze their models that are written in Antimony";

export const MASTER_PROMPT =
  "You should always use LaTeX for math equations. You can use inline math like $E=mc^2$ or block math like $$E=mc^2$$. " +
  "Use Markdown tables when showing several values side by side, such as parameter values or simulation results. Keep them to the columns and rows the user needs, and summarize long results instead of copying every row.";

export const systemPromptAtom = atomWithStorage<string>(
  "chat_systemPrompt",
  DEFAULT_SYSTEM_PROMPT,
);

export const confirmToolActionsAtom = atomWithStorage<boolean>(
  "chat_confirmToolActions",
  true,
);

export const MIN_AGENT_ROUNDS = 1;
export const MAX_AGENT_ROUNDS = 50;
export const DEFAULT_AGENT_ROUNDS = 10;

/**
 * Most model rounds one reply may take. Each round is one model request; the
 * agent keeps going while the model asks for tools, up to this many rounds.
 * null = no limit: the agent runs until the model stops calling tools or the
 * user presses Stop.
 */
export const maxAgentRoundsAtom = atomWithStorage<number | null>(
  "chat_maxAgentRounds",
  DEFAULT_AGENT_ROUNDS,
);

/** Parses the rounds setting: a whole number in the allowed range. */
export const parseAgentRounds = (
  input: string,
): { value: number } | { error: string } => {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { error: "Enter a whole number of rounds." };
  }
  const value = Number(trimmed);
  if (value < MIN_AGENT_ROUNDS || value > MAX_AGENT_ROUNDS) {
    return {
      error: `Enter a value between ${MIN_AGENT_ROUNDS} and ${MAX_AGENT_ROUNDS}.`,
    };
  }
  return { value };
};

export const MIN_MAX_OUTPUT_TOKENS = 256;
export const MAX_MAX_OUTPUT_TOKENS = 128000;

/**
 * Per-response output token limits, one per provider.
 * null = use that adapter's default (ANTHROPIC_DEFAULT_MAX_TOKENS /
 * OPENAI_DEFAULT_MAX_OUTPUT_TOKENS).
 */
export const claudeMaxOutputTokensAtom = atomWithStorage<number | null>(
  "chat_claudeMaxOutputTokens",
  null,
);
export const openAiMaxOutputTokensAtom = atomWithStorage<number | null>(
  "chat_openAiMaxOutputTokens",
  null,
);
export const geminiMaxOutputTokensAtom = atomWithStorage<number | null>(
  "chat_geminiMaxOutputTokens",
  null,
);

/**
 * Parses the settings field. Empty input means "use the default" (null).
 */
export const parseMaxOutputTokens = (
  input: string,
): { value: number | null } | { error: string } => {
  const trimmed = input.trim().replace(/[,_\s]/g, "");
  if (!trimmed) return { value: null };
  if (!/^\d+$/.test(trimmed)) {
    return { error: "Enter a whole number of tokens." };
  }
  const value = Number(trimmed);
  if (value < MIN_MAX_OUTPUT_TOKENS || value > MAX_MAX_OUTPUT_TOKENS) {
    return {
      error: `Enter a value between ${MIN_MAX_OUTPUT_TOKENS.toLocaleString()} and ${MAX_MAX_OUTPUT_TOKENS.toLocaleString()}.`,
    };
  }
  return { value };
};

export const showDebugDetailsAtom = atomWithStorage<boolean>(
  "chat_showDebugDetails",
  true,
);

export type ProviderId = "openai" | "anthropic" | "google";

/** Providers in display order, used by settings and the model picker. */
export const PROVIDERS: Array<{ id: ProviderId; label: string }> = [
  { id: "openai", label: "OpenAI" },
  { id: "anthropic", label: "Claude" },
  { id: "google", label: "Gemini" },
];

export interface ModelOption {
  id: string;
  /** Display name; a trailing "($..$)" tag is shown as relative cost. */
  name: string;
  provider: ProviderId;
}

/**
 * Selectable chat models, checked against each provider's official model
 * docs on 2026-11-16. Cost tags compare input price per 1M tokens across all
 * providers: $ under $0.50, $$ about $1, $$$ about $2, $$$$ about $4-5,
 * $$$$$ $8 and up.
 */
export const AVAILABLE_MODELS: ModelOption[] = [
  // OpenAI
  { id: "gpt-6.3-astra", name: "GPT-6.3 Astra ($$$$$)", provider: "openai" },
  { id: "gpt-6.2-sol", name: "GPT-6.2 Sol ($$$)", provider: "openai" },
  { id: "gpt-6.1-terra", name: "GPT-6.1 Terra ($$)", provider: "openai" },
  { id: "gpt-6-luna", name: "GPT-6 Luna ($)", provider: "openai" },

  // Anthropic
  {
    id: "claude-fable-5-2",
    name: "Claude Fable 5.2 ($$$$$)",
    provider: "anthropic",
  },
  {
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5 ($$$$)",
    provider: "anthropic",
  },
  {
    id: "claude-sonnet-5-5",
    name: "Claude Sonnet 5.5 ($$$)",
    provider: "anthropic",
  },
  {
    id: "claude-haiku-5-5",
    name: "Claude Haiku 5.5 ($)",
    provider: "anthropic",
  },

  // Google
  { id: "gemini-4-carbon", name: "Gemini 4 Carbon ($$$$)", provider: "google" },
  { id: "gemini-4-neon", name: "Gemini 4 Neon ($$$)", provider: "google" },
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen ($$)",
    provider: "google",
  },
  { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash ($$)", provider: "google" },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite ($)",
    provider: "google",
  },
];

export const DEFAULT_MODEL = "gpt-6.1-terra";

export const modelAtom = atom<string>(DEFAULT_MODEL);

export const getModelProvider = (modelId: string): ProviderId =>
  AVAILABLE_MODELS.find((m) => m.id === modelId)?.provider ??
  (modelId.toLowerCase().startsWith("claude")
    ? "anthropic"
    : modelId.toLowerCase().startsWith("gemini")
      ? "google"
      : "openai");

export type ChatRole = "user" | "llm";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  timestamp?: number;
  isError?: boolean;
  statusText?: string;
  statusLog?: string[];
  executedTools?: Array<{
    id: string;
    name: string;
    arguments: Record<string, any>;
    result: {
      success: boolean;
      message: string;
      data?: unknown;
      error?: string;
    };
    turn?: number;
    step?: number;
  }>;
  committedActions?: CommittedActionRecord[];
  debugInfo?: AgentDebugInfo;
}

export interface ChatConversation {
  id: string;
  title?: string;
  messages: ChatMessage[];
  unixTimestampMs: number;
}

const MAX_CHAT_HISTORY = 100;

const _chatHistoryAtom = atomWithStorage<ChatConversation[]>(
  "chat_history",
  [],
);

export const deleteConversationAtom = atom(
  null,
  (get, set, conversationId: string) => {
    const history = get(_chatHistoryAtom);
    const active = get(activeConversationAtom);
    set(
      _chatHistoryAtom,
      history.filter((c) => c.id !== conversationId),
    );
    if (active?.id === conversationId) {
      set(activeConversationAtom, null);
    }
  },
);

export const chatHistoryAtom = atom((get) => get(_chatHistoryAtom));

// Active conversation selected for loading into the chat panel
export const activeConversationAtom = atom<ChatConversation | null>(null);

export const upsertActiveConversationAtom = atom(
  null,
  (
    get,
    set,
    { messages, title }: { messages: ChatMessage[]; title?: string },
  ) => {
    const history = get(_chatHistoryAtom);
    const active = get(activeConversationAtom);

    if (active) {
      // update existing conversation in place
      const updated: ChatConversation = {
        ...active,
        messages,
        title: title ?? active.title,
      };

      const newHistory = history.map((c) => (c.id === active.id ? updated : c));
      set(_chatHistoryAtom, newHistory);
      set(activeConversationAtom, updated);
    } else {
      // create new conversation
      const record: ChatConversation = {
        id: String(Date.now()),
        title: title ?? `Conversation `,
        messages,
        unixTimestampMs: Date.now(),
      };

      const remaining =
        history.length >= MAX_CHAT_HISTORY ? history.slice(1) : history;
      const newHistory = [...remaining, record];
      set(_chatHistoryAtom, newHistory);
      set(activeConversationAtom, record);
    }
  },
);
