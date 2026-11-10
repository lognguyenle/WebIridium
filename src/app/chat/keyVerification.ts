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
