import type { ProviderId } from "@/globals/chat";
import {
  ANTHROPIC_DEFAULT_MAX_TOKENS,
  OPENAI_DEFAULT_MAX_OUTPUT_TOKENS,
  GEMINI_DEFAULT_MAX_OUTPUT_TOKENS,
} from "@/features/chat/harness";

export type ApiKeys = Record<ProviderId, string | null>;

/** UI details for each provider. */
export const PROVIDER_META: Record<
  ProviderId,
  {
    /** Phrase used in the missing-key prompt, e.g. "a Claude" in "Please enter a Claude API key". */
    article: string;
    keyLabel: string;
    keyPlaceholder: string;
    defaultMaxOutputTokens: number;
    companyName: string;
  }
> = {
  openai: {
    article: "an OpenAI",
    keyLabel: "OpenAI API Key",
    keyPlaceholder: "Enter OpenAI API key (sk-...)",
    defaultMaxOutputTokens: OPENAI_DEFAULT_MAX_OUTPUT_TOKENS,
    companyName: "OpenAI",
  },
  anthropic: {
    article: "a Claude",
    keyLabel: "Claude API Key",
    keyPlaceholder: "Enter Claude API key (sk-...)",
    defaultMaxOutputTokens: ANTHROPIC_DEFAULT_MAX_TOKENS,
    companyName: "Anthropic",
  },
  google: {
    article: "a Gemini",
    keyLabel: "Gemini API Key",
    keyPlaceholder: "Enter Gemini API key",
    defaultMaxOutputTokens: GEMINI_DEFAULT_MAX_OUTPUT_TOKENS,
    companyName: "Google",
  },
};
