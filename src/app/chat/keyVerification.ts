import type { ProviderId } from "@/globals/chat";

export const verifyOpenAiKey = async (keyInput: string) => {
  if (!keyInput.startsWith("sk-")) {
    throw new Error("Invalid API Key format (must start with sk-)");
  }

  const resp = await fetch("https://api.openai.com/v1/models", {
    headers: { Authorization: `Bearer ${keyInput}` },
  });

  if (!resp.ok) {
    throw new Error(`Invalid API Key (Status ${resp.status})`);
  }
};

export const verifyClaudeKey = async (keyInput: string) => {
  if (!keyInput.startsWith("sk-")) {
    throw new Error("Invalid API Key format (must start with sk-)");
  }

  const resp = await fetch("https://api.anthropic.com/v1/models", {
    headers: {
      "x-api-key": keyInput,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(
      `Invalid API Key (Status ${resp.status}): ${text.slice(0, 100)}`,
    );
  }
};

export const verifyGeminiKey = async (keyInput: string) => {
  if (!keyInput.trim()) {
    throw new Error("API key cannot be empty");
  }

  // Listing models is a cheap, read-only call that fails on a bad key
  const resp = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
    { headers: { "x-goog-api-key": keyInput } },
  );

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(
      `Invalid API Key (Status ${resp.status}): ${text.slice(0, 100)}`,
    );
  }
};

export const verifyApiKey: Record<
  ProviderId,
  (keyInput: string) => Promise<void>
> = {
  openai: verifyOpenAiKey,
  anthropic: verifyClaudeKey,
  google: verifyGeminiKey,
};
