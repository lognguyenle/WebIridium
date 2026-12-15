import type { AgentDebugInfo } from "@/features/chat/harness";

export interface TokenTotals {
  /** Model requests (rounds). */
  requests: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

export interface ModelUsage extends TokenTotals {
  /** Model id as recorded on the reply, e.g. "claude-sonnet-5-5". */
  model: string;
}

export interface SessionUsage extends TokenTotals {
  /** Replies that reported usage. */
  replies: number;
  /**
   * Size of the latest model request: what it sent plus what it wrote, which
   * is roughly what the next request starts from. null before any reply.
   */
  contextTokens: number | null;
  /** Totals per model, in the order each model was first used. */
  byModel: ModelUsage[];
}

const emptyTotals = (): TokenTotals => ({
  requests: 0,
  inputTokens: 0,
  cachedTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
});

// Usage can come from an imported conversation file, so ignore anything that
// is not a usable count
const count = (n: unknown): number =>
  typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;

/** Adds up the token usage of every reply in a conversation. */
export const summarizeSessionUsage = (
  messages: ReadonlyArray<{ debugInfo?: AgentDebugInfo }>,
): SessionUsage => {
  const total: SessionUsage = {
    ...emptyTotals(),
    replies: 0,
    contextTokens: null,
    byModel: [],
  };
  const perModel = new Map<string, ModelUsage>();

  for (const m of messages) {
    const turns = Array.isArray(m.debugInfo?.turns) ? m.debugInfo.turns : [];
    let counted = false;
    for (const turn of turns) {
      const u = turn.usage;
      if (!u) continue;
      counted = true;
      const input = count(u.promptTokens);
      const output = count(u.completionTokens);
      const cached = count(u.cachedTokens);
      const reasoning = count(u.reasoningTokens);

      const modelId =
        (typeof turn.model === "string" && turn.model) ||
        (typeof m.debugInfo?.model === "string" && m.debugInfo.model) ||
        "Unknown model";
      let entry = perModel.get(modelId);
      if (!entry) {
        entry = { model: modelId, ...emptyTotals() };
        perModel.set(modelId, entry);
      }

      for (const t of [total, entry]) {
        t.requests++;
        t.inputTokens += input;
        t.cachedTokens += cached;
        t.outputTokens += output;
        t.reasoningTokens += reasoning;
      }
      total.contextTokens = input + output;
    }
    if (counted) total.replies++;
  }
  total.byModel = [...perModel.values()];
  return total;
};
