import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  executeHarnessTurn,
  CANCELLED_BY_USER,
} from "../chat/harness/orchestrator";
import { readServerSentEvents } from "../chat/harness/adapters/streaming";
import { type AgentTool, type ToolContext } from "../chat/harness/types";

const encoder = new TextEncoder();

interface FakeStreamOptions {
  /** Split the raw bytes into chunks of this size, to exercise buffering. */
  chunkSize?: number;
  /** After the events, wait until this signal aborts and then fail the read. */
  hangUntilAborted?: AbortSignal;
}

/** A minimal fetch Response whose body streams the given SSE text. */
const sseResponse = (raw: string, opts: FakeStreamOptions = {}) => {
  const bytes = encoder.encode(raw);
  const size = opts.chunkSize ?? 7;
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += size) {
    chunks.push(bytes.slice(i, i + size));
  }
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
        read: () => {
          if (i < chunks.length) {
            return Promise.resolve({ done: false, value: chunks[i++] });
          }
          const signal = opts.hangUntilAborted;
          if (signal) {
            return new Promise((_, reject) => {
              const fail = () =>
                reject(new DOMException("Aborted", "AbortError"));
              if (signal.aborted) fail();
              else signal.addEventListener("abort", fail);
            });
          }
          return Promise.resolve({ done: true, value: undefined });
        },
      }),
    },
  };
};

const sse = (events: Array<Record<string, unknown>>, named = false) =>
  events
    .map(
      (e) =>
        `${named ? `event: ${String(e.type)}\n` : ""}data: ${JSON.stringify(e)}\n\n`,
    )
    .join("");

interface Captured {
  url: string;
  body: Record<string, unknown>;
  signal?: AbortSignal;
}

/** fetch mock that serves one response per call, in order. */
const mockFetch = (
  responses: Array<(signal?: AbortSignal) => unknown>,
): Captured[] => {
  const calls: Captured[] = [];
  let n = 0;
  global.fetch = vi
    .fn()
    .mockImplementation(
      (url: string, init: { body: string; signal?: AbortSignal }) => {
        calls.push({
          url,
          body: JSON.parse(init.body) as Record<string, unknown>,
          signal: init.signal,
        });
        const make = responses[Math.min(n++, responses.length - 1)];
        return Promise.resolve(make(init.signal));
      },
    );
  return calls;
};

const makeTool = (
  execute: AgentTool["execute"] = vi
    .fn()
    .mockResolvedValue({ success: true, message: "done" }),
): AgentTool => ({
  name: "configure_time_course",
  description: "Configure",
  mutatesState: true,
  parameters: { type: "object", properties: { endTime: { type: "number" } } },
  execute,
});

describe("readServerSentEvents", () => {
  it("should parse events split across chunks, CRLF lines, comments, and multi-line data", async () => {
    const raw =
      ": keep-alive\r\n\r\nevent: a\r\ndata: one\r\n\r\ndata: line1\ndata: line2\n\ndata: tail";
    const events: Array<{ event?: string; data: string }> = [];
    await readServerSentEvents(
      sseResponse(raw, { chunkSize: 3 }) as unknown as Response,
      (e) => events.push(e),
    );
    expect(events).toEqual([
      { event: "a", data: "one" },
      { event: undefined, data: "line1\nline2" },
      { event: undefined, data: "tail" },
    ]);
  });
});

describe("streamed replies", () => {
  let context: ToolContext;

  beforeEach(() => {
    context = { get: vi.fn(), set: vi.fn() };
    vi.restoreAllMocks();
  });

  it("should stream OpenAI text and parse the final response event", async () => {
    const calls = mockFetch([
      () =>
        sseResponse(
          sse(
            [
              { type: "response.created", response: {} },
              { type: "response.output_text.delta", delta: "Hel" },
              { type: "response.output_text.delta", delta: "lo there" },
              {
                type: "response.completed",
                response: {
                  model: "gpt-6.1-terra",
                  output: [
                    {
                      type: "message",
                      content: [{ type: "output_text", text: "Hello there" }],
                    },
                  ],
                  usage: { input_tokens: 10, output_tokens: 3 },
                },
              },
            ],
            true,
          ),
        ),
    ]);
    const updates: string[] = [];

    const result = await executeHarnessTurn({
      model: "gpt-6.1-terra",
      openAiApiKey: "sk-x",
      messages: [{ role: "user", text: "hi" }],
      tools: [],
      context,
      onReplyText: (t) => updates.push(t),
    });

    expect(calls[0].body.stream).toBe(true);
    expect(updates).toContain("Hel");
    expect(updates).toContain("Hello there");
    expect(result.reply).toBe("Hello there");
    expect(result.usage?.promptTokens).toBe(10);
  });

  it("should rebuild Claude tool calls from streamed partial JSON and join round text", async () => {
    const execute = vi.fn().mockResolvedValue({ success: true, message: "ok" });
    const calls = mockFetch([
      () =>
        sseResponse(
          sse(
            [
              {
                type: "message_start",
                message: {
                  id: "msg_1",
                  model: "claude-sonnet-5-5",
                  role: "assistant",
                  usage: { input_tokens: 50 },
                },
              },
              {
                type: "content_block_start",
                index: 0,
                content_block: { type: "text", text: "" },
              },
              {
                type: "content_block_delta",
                index: 0,
                delta: { type: "text_delta", text: "Setting the " },
              },
              {
                type: "content_block_delta",
                index: 0,
                delta: { type: "text_delta", text: "time course." },
              },
              { type: "content_block_stop", index: 0 },
              {
                type: "content_block_start",
                index: 1,
                content_block: {
                  type: "tool_use",
                  id: "toolu_1",
                  name: "configure_time_course",
                  input: {},
                },
              },
              {
                type: "content_block_delta",
                index: 1,
                delta: { type: "input_json_delta", partial_json: '{"end' },
              },
              {
                type: "content_block_delta",
                index: 1,
                delta: {
                  type: "input_json_delta",
                  partial_json: 'Time": 150}',
                },
              },
              { type: "content_block_stop", index: 1 },
              {
                type: "message_delta",
                delta: { stop_reason: "tool_use" },
                usage: { output_tokens: 20 },
              },
              { type: "message_stop" },
            ],
            true,
          ),
        ),
      () =>
        sseResponse(
          sse([
            { type: "message_start", message: { usage: { input_tokens: 80 } } },
            {
              type: "content_block_start",
              index: 0,
              content_block: { type: "text", text: "" },
            },
            {
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text: "Done." },
            },
            { type: "content_block_stop", index: 0 },
            {
              type: "message_delta",
              delta: { stop_reason: "end_turn" },
              usage: { output_tokens: 2 },
            },
          ]),
        ),
    ]);
    const updates: string[] = [];

    const result = await executeHarnessTurn({
      model: "claude-sonnet-5-5",
      claudeApiKey: "sk-ant",
      messages: [{ role: "user", text: "simulate 150s" }],
      tools: [makeTool(execute)],
      context,
      requireConfirmation: false,
      onReplyText: (t) => updates.push(t),
    });

    expect(calls[0].body.stream).toBe(true);
    expect(execute).toHaveBeenCalledWith({ endTime: 150 }, context);

    // Round 2 re-sends the rebuilt assistant content
    const messages = calls[1].body.messages as Array<{
      role: string;
      content: Array<Record<string, unknown>>;
    }>;
    const assistant = messages[messages.length - 2];
    expect(assistant.content[0]).toEqual({
      type: "text",
      text: "Setting the time course.",
    });
    expect(assistant.content[1]).toEqual(
      expect.objectContaining({ type: "tool_use", input: { endTime: 150 } }),
    );

    expect(result.reply).toBe("Setting the time course.\n\nDone.");
    expect(updates.at(-1)).toBe("Setting the time course.\n\nDone.");
    expect(updates).toContain("Setting the");
    expect(result.debugInfo?.turns[0].usage).toEqual({
      promptTokens: 50,
      completionTokens: 20,
      totalTokens: 70,
    });
  });

  it("should flag a Claude stream cut off at max_tokens as truncated", async () => {
    const execute = vi.fn();
    mockFetch([
      () =>
        sseResponse(
          sse([
            { type: "message_start", message: { usage: {} } },
            {
              type: "content_block_start",
              index: 0,
              content_block: {
                type: "tool_use",
                id: "toolu_1",
                name: "configure_time_course",
                input: {},
              },
            },
            {
              type: "content_block_delta",
              index: 0,
              delta: { type: "input_json_delta", partial_json: '{"endTi' },
            },
            { type: "content_block_stop", index: 0 },
            { type: "message_delta", delta: { stop_reason: "max_tokens" } },
          ]),
        ),
      () =>
        sseResponse(
          sse([
            {
              type: "content_block_start",
              index: 0,
              content_block: { type: "text", text: "Retrying." },
            },
            { type: "message_delta", delta: { stop_reason: "end_turn" } },
          ]),
        ),
    ]);

    const result = await executeHarnessTurn({
      model: "claude-sonnet-5-5",
      claudeApiKey: "sk-ant",
      messages: [{ role: "user", text: "go" }],
      tools: [makeTool(execute)],
      context,
      requireConfirmation: false,
      onReplyText: () => {},
    });

    expect(execute).not.toHaveBeenCalled();
    expect(result.executedTools[0].result.error).toBe("OUTPUT_TRUNCATED");
  });

  it("should stream Gemini via streamGenerateContent and keep thought signatures", async () => {
    const calls = mockFetch([
      () =>
        sseResponse(
          sse([
            {
              candidates: [
                { content: { role: "model", parts: [{ text: "Simu" }] } },
              ],
            },
            {
              candidates: [
                { content: { role: "model", parts: [{ text: "lating." }] } },
              ],
            },
            {
              candidates: [
                {
                  content: {
                    role: "model",
                    parts: [
                      {
                        functionCall: {
                          name: "configure_time_course",
                          args: { endTime: 150 },
                        },
                        thoughtSignature: "sig-1",
                      },
                    ],
                  },
                  finishReason: "STOP",
                },
              ],
              usageMetadata: {
                promptTokenCount: 30,
                candidatesTokenCount: 8,
                totalTokenCount: 38,
              },
            },
          ]),
        ),
      () =>
        sseResponse(
          sse([
            {
              candidates: [
                {
                  content: { role: "model", parts: [{ text: "Done." }] },
                  finishReason: "STOP",
                },
              ],
            },
          ]),
        ),
    ]);

    const result = await executeHarnessTurn({
      model: "gemini-4-hydrogen",
      geminiApiKey: "g",
      messages: [{ role: "user", text: "simulate" }],
      tools: [makeTool()],
      context,
      requireConfirmation: false,
      onReplyText: () => {},
    });

    expect(calls[0].url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:streamGenerateContent?alt=sse",
    );
    const contents = calls[1].body.contents as Array<{
      role: string;
      parts: Array<Record<string, unknown>>;
    }>;
    const modelTurn = contents[contents.length - 2];
    expect(modelTurn.parts[0]).toEqual({ text: "Simulating." });
    expect(modelTurn.parts[1].thoughtSignature).toBe("sig-1");
    expect(result.reply).toBe("Simulating.\n\nDone.");
    expect(result.debugInfo?.turns[0].usage?.totalTokens).toBe(38);
  });

  it("should keep streamed text and stop when the user stops mid-stream", async () => {
    const controller = new AbortController();
    const calls = mockFetch([
      (signal) =>
        sseResponse(
          sse([
            { type: "response.output_text.delta", delta: "Partial answer" },
          ]),
          { hangUntilAborted: signal },
        ),
    ]);

    const result = await executeHarnessTurn({
      model: "gpt-6.1-terra",
      openAiApiKey: "sk-x",
      messages: [{ role: "user", text: "hi" }],
      tools: [],
      context,
      signal: controller.signal,
      onReplyText: (t) => {
        if (t === "Partial answer") controller.abort();
      },
    });

    expect(calls[0].signal).toBe(controller.signal);
    expect(result.stopped).toBe(true);
    expect(result.reply).toBe("Partial answer");
  });

  it("should cancel the rest of a batch and skip the next round when stopped during a tool", async () => {
    const controller = new AbortController();
    const first = vi.fn().mockImplementation(() => {
      controller.abort();
      return Promise.resolve({ success: true, message: "first done" });
    });
    const second = vi.fn();
    const calls = mockFetch([
      () => ({
        ok: true,
        json: () =>
          Promise.resolve({
            content: [
              { type: "text", text: "Doing two things." },
              { type: "tool_use", id: "t1", name: "first_tool", input: {} },
              { type: "tool_use", id: "t2", name: "second_tool", input: {} },
            ],
            stop_reason: "tool_use",
          }),
      }),
    ]);

    const result = await executeHarnessTurn({
      model: "claude-sonnet-5-5",
      claudeApiKey: "sk-ant",
      messages: [{ role: "user", text: "go" }],
      tools: [
        { ...makeTool(first), name: "first_tool" },
        { ...makeTool(second), name: "second_tool" },
      ],
      context,
      requireConfirmation: false,
      signal: controller.signal,
    });

    expect(calls).toHaveLength(1);
    expect(first).toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(result.stopped).toBe(true);
    expect(result.executedTools[0].result.success).toBe(true);
    expect(result.executedTools[1].result.error).toBe(CANCELLED_BY_USER);
    expect(result.reply).toBe("Doing two things.");
  });

  it("should treat a confirmation closed by Stop as cancelled, not declined", async () => {
    const controller = new AbortController();
    const execute = vi.fn();
    mockFetch([
      () => ({
        ok: true,
        json: () =>
          Promise.resolve({
            content: [
              {
                type: "tool_use",
                id: "t1",
                name: "configure_time_course",
                input: { endTime: 5 },
              },
            ],
            stop_reason: "tool_use",
          }),
      }),
    ]);

    const result = await executeHarnessTurn({
      model: "claude-sonnet-5-5",
      claudeApiKey: "sk-ant",
      messages: [{ role: "user", text: "go" }],
      tools: [makeTool(execute)],
      context,
      requireConfirmation: true,
      signal: controller.signal,
      onConfirmAction: () => {
        controller.abort();
        return Promise.resolve(false);
      },
    });

    expect(execute).not.toHaveBeenCalled();
    expect(result.stopped).toBe(true);
    expect(result.executedTools[0].result.error).toBe(CANCELLED_BY_USER);
  });

  it("should fall back to plain JSON when a streamed request gets a JSON reply", async () => {
    mockFetch([
      () => ({
        ok: true,
        json: () => Promise.resolve({ output_text: "plain reply" }),
      }),
    ]);

    const result = await executeHarnessTurn({
      model: "gpt-6.1-terra",
      openAiApiKey: "sk-x",
      messages: [{ role: "user", text: "hi" }],
      tools: [],
      context,
      onReplyText: () => {},
    });

    expect(result.reply).toBe("plain reply");
  });
});
