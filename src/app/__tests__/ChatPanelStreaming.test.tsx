import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithinWorkspace } from "@/testing-utils/render";
import ChatPanel from "../ChatPanel";

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const encoder = new TextEncoder();

/** OpenAI-style event stream that sends `deltas`, then waits until aborted. */
const hangingStream = (deltas: string[], signal?: AbortSignal) => {
  const chunks = deltas.map((delta) =>
    encoder.encode(
      `data: ${JSON.stringify({ type: "response.output_text.delta", delta })}\n\n`,
    ),
  );
  let i = 0;
  return {
    ok: true,
    status: 200,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "content-type" ? "text/event-stream" : null,
    },
    body: {
      getReader: () => ({
        read: () =>
          i < chunks.length
            ? Promise.resolve({ done: false, value: chunks[i++] })
            : new Promise((_, reject) => {
                const fail = () =>
                  reject(new DOMException("Aborted", "AbortError"));
                if (!signal || signal.aborted) fail();
                else signal.addEventListener("abort", fail);
              }),
      }),
    },
  };
};

describe("ChatPanel streaming", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should show streamed text live and keep it when the user stops", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    global.fetch = vi
      .fn()
      .mockImplementation((_url: string, init: { signal?: AbortSignal }) =>
        Promise.resolve(
          hangingStream(["The repressilator ", "oscillates."], init.signal),
        ),
      );

    await renderWithinWorkspace(<ChatPanel visible={true} />);
    const startBtn = screen.queryByRole("button", {
      name: /start new conversation/i,
    });
    if (startBtn) await userEvent.click(startBtn);

    await userEvent.type(
      screen.getByLabelText("Message input"),
      "What does it do?",
    );
    await userEvent.click(screen.getByLabelText("Send message"));

    // Text appears while the reply is still running
    const streaming = await screen.findByTestId("streaming-text");
    expect(
      await within(streaming).findByText("The repressilator oscillates."),
    ).toBeInTheDocument();
    const stop = screen.getByRole("button", { name: "Stop response" });
    expect(
      screen.queryByRole("button", { name: "Send message" }),
    ).not.toBeInTheDocument();

    await userEvent.click(stop);

    // The partial reply is kept, marked as stopped, and input is usable again
    expect(await screen.findByText("Stopped by user.")).toBeInTheDocument();
    expect(
      screen.getByText("The repressilator oscillates."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("streaming-text")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Send message" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Message input")).toBeEnabled();
  });
});
