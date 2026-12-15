import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ChatInputOptions } from "../chat/ChatInputOptions";
import { summarizeSessionUsage, type SessionUsage } from "../chat/sessionUsage";
import type { AgentDebugInfo } from "@/features/chat/harness";
import { TooltipProvider } from "@/components/Tooltip";

const debugInfoFor = (
  usages: Array<{ p: number; c: number; cached?: number }>,
  model = "claude-sonnet-5-5",
): AgentDebugInfo => ({
  provider: "anthropic",
  model,
  systemPrompt: "",
  initialMessages: [],
  totalTurns: usages.length,
  totalSteps: 0,
  turns: usages.map((u, i) => ({
    turn: i + 1,
    usage: {
      promptTokens: u.p,
      completionTokens: u.c,
      totalTokens: u.p + u.c,
      ...(u.cached ? { cachedTokens: u.cached } : {}),
    },
    modelResponse: { toolCalls: [] },
    toolExecutions: [],
  })),
});

const emptyUsage = summarizeSessionUsage([]);

const setup = (
  overrides: Partial<Parameters<typeof ChatInputOptions>[0]> = {},
) => {
  const props = {
    maxRounds: 10,
    onMaxRoundsChange: vi.fn(),
    confirmToolActions: true,
    onConfirmToolActionsChange: vi.fn(),
    usage: emptyUsage,
    ...overrides,
  };
  render(
    <TooltipProvider>
      <ChatInputOptions {...props} />
    </TooltipProvider>,
  );
  return props;
};

describe("summarizeSessionUsage", () => {
  it("adds up every round and keeps the latest request as the context", () => {
    const usage: SessionUsage = summarizeSessionUsage([
      { debugInfo: debugInfoFor([{ p: 1000, c: 100, cached: 800 }]) },
      {},
      {
        debugInfo: debugInfoFor([
          { p: 2000, c: 50 },
          { p: 2500, c: 300 },
        ]),
      },
    ]);
    expect(usage).toEqual({
      replies: 2,
      requests: 3,
      inputTokens: 5500,
      cachedTokens: 800,
      outputTokens: 450,
      reasoningTokens: 0,
      contextTokens: 2800,
      byModel: [
        {
          model: "claude-sonnet-5-5",
          requests: 3,
          inputTokens: 5500,
          cachedTokens: 800,
          outputTokens: 450,
          reasoningTokens: 0,
        },
      ],
    });
  });

  it("splits totals by model and ignores bad numbers", () => {
    const bad = debugInfoFor([{ p: 100, c: 10 }], "gpt-6.1-terra");
    // An imported file could carry anything
    (bad.turns[0].usage as unknown as { promptTokens: unknown }).promptTokens =
      "lots";
    const usage = summarizeSessionUsage([
      { debugInfo: debugInfoFor([{ p: 1000, c: 100 }]) },
      { debugInfo: bad },
      { debugInfo: debugInfoFor([{ p: 3000, c: 200 }]) },
    ]);
    expect(
      usage.byModel.map((m) => [m.model, m.requests, m.inputTokens]),
    ).toEqual([
      ["claude-sonnet-5-5", 2, 4000],
      ["gpt-6.1-terra", 1, 0],
    ]);
  });

  it("has no context before any reply", () => {
    expect(emptyUsage.contextTokens).toBeNull();
    expect(emptyUsage.replies).toBe(0);
  });
});

describe("ChatInputOptions", () => {
  it("changes the round limit", () => {
    const props = setup();
    fireEvent.click(
      screen.getByRole("button", { name: /^Max Rounds per Reply:/ }),
    );
    expect(
      screen.getByRole("option", { name: "10 rounds (default)" }),
    ).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("option", { name: "20 rounds" }));
    expect(props.onMaxRoundsChange).toHaveBeenCalledWith(20);
  });

  it("lists a custom round limit from Settings as selected", () => {
    setup({ maxRounds: 7 });
    expect(
      screen.getByRole("button", { name: /^Max Rounds per Reply:/ }),
    ).toHaveTextContent("7 rounds");
    fireEvent.click(
      screen.getByRole("button", { name: /^Max Rounds per Reply:/ }),
    );
    expect(screen.getByRole("option", { name: "7 rounds" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("offers an unlimited round setting", () => {
    const props = setup();
    fireEvent.click(
      screen.getByRole("button", { name: /^Max Rounds per Reply:/ }),
    );
    fireEvent.click(screen.getByRole("option", { name: /Unlimited/ }));
    expect(props.onMaxRoundsChange).toHaveBeenCalledWith(null);
  });

  it("shows an unlimited setting on the trigger", () => {
    setup({ maxRounds: null });
    expect(
      screen.getByRole("button", {
        name: "Max Rounds per Reply: Unlimited rounds",
      }),
    ).toBeInTheDocument();
  });

  it("names each control by what it is and its current value", () => {
    setup();
    expect(
      screen.getByRole("button", { name: "Max Rounds per Reply: 10 rounds" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Permissions: Ask before changes" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Context and Token Usage: 0 tokens in context",
      }),
    ).toBeInTheDocument();
  });

  it("switches permissions", () => {
    const props = setup();
    const trigger = screen.getByRole("button", { name: /^Permissions:/ });
    expect(trigger).toHaveTextContent("Ask before changes");
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("option", { name: /Run without asking/ }));
    expect(props.onConfirmToolActionsChange).toHaveBeenCalledWith(false);
  });

  it("shows session usage", () => {
    setup({
      usage: summarizeSessionUsage([
        { debugInfo: debugInfoFor([{ p: 12000, c: 345, cached: 9000 }]) },
      ]),
    });
    const trigger = screen.getByRole("button", {
      name: /^Context and Token Usage:/,
    });
    expect(trigger).toHaveTextContent("12,345 tokens in context");
    fireEvent.click(trigger);
    expect(screen.getByText("Context in use")).toBeInTheDocument();
    expect(screen.getByText("12,345")).toBeInTheDocument();
    expect(screen.getByText("From cache")).toBeInTheDocument();
    expect(screen.getByText("9,000")).toBeInTheDocument();
  });

  it("says when there is no usage yet", () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", { name: /^Context and Token Usage:/ }),
    );
    expect(
      screen.getByText("No usage yet in this conversation."),
    ).toBeInTheDocument();
  });

  it("opens a usage-by-model window", () => {
    setup({
      usage: summarizeSessionUsage([
        { debugInfo: debugInfoFor([{ p: 1000, c: 100 }]) },
        { debugInfo: debugInfoFor([{ p: 2000, c: 50 }], "gpt-6.1-terra") },
      ]),
    });
    fireEvent.click(
      screen.getByRole("button", { name: /^Context and Token Usage:/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "More info: usage by model" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Token usage" });
    expect(dialog).toBeInTheDocument();
    expect(
      screen.getByRole("rowheader", { name: /Claude Sonnet 5\.5/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("rowheader", { name: /GPT-6\.1 Terra/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("rowheader", { name: "All models" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Close token usage dialog" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
