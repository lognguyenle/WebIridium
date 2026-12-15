import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  executeHarnessTurn,
  HarnessTurnError,
  SKIPPED_AFTER_FAILURE,
} from "../chat/harness/orchestrator";
import {
  type AgentTool,
  type ToolContext,
  type HarnessProgressUpdate,
} from "../chat/harness/types";

vi.mock("@/globals/chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/globals/chat")>()),
  AVAILABLE_MODELS: [
    { id: "gpt-5.4-mini", name: "GPT-5.4 Mini", provider: "openai" },
    {
      id: "claude-sonnet-4-6",
      name: "Claude 4.6 Sonnet",
      provider: "anthropic",
    },
  ],
  DEFAULT_SYSTEM_PROMPT: "Default prompt",
  MASTER_PROMPT: "Master prompt",
}));

describe("executeHarnessTurn multi-turn action orchestration", () => {
  let mockContext: ToolContext;

  beforeEach(() => {
    mockContext = {
      get: vi.fn(),
      set: vi.fn(),
    };
    vi.restoreAllMocks();
  });

  it("handles multi-turn tool calling across consecutive rounds with OpenAI", async () => {
    const executedSteps: string[] = [];
    const dummyToolA: AgentTool = {
      name: "tool_alpha",
      description: "First tool",
      parameters: { type: "object", properties: {} },
      execute: vi.fn().mockImplementation(() => {
        executedSteps.push("tool_alpha");
        return { success: true, message: "Alpha executed successfully" };
      }),
    };

    const dummyToolB: AgentTool = {
      name: "tool_beta",
      description: "Second tool",
      parameters: { type: "object", properties: {} },
      execute: vi.fn().mockImplementation(() => {
        executedSteps.push("tool_beta");
        return { success: true, message: "Beta executed successfully" };
      }),
    };

    let fetchCallCount = 0;
    global.fetch = vi.fn().mockImplementation(() => {
      fetchCallCount++;
      if (fetchCallCount === 1) {
        // Round 1: Model calls tool_alpha
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "call_1",
                        type: "function",
                        function: { name: "tool_alpha", arguments: "{}" },
                      },
                    ],
                  },
                },
              ],
            }),
        });
      } else if (fetchCallCount === 2) {
        // Round 2: Model calls tool_beta
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "call_2",
                        type: "function",
                        function: { name: "tool_beta", arguments: "{}" },
                      },
                    ],
                  },
                },
              ],
            }),
        });
      } else {
        // Round 3: Model finishes with explanation
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: "Completed both Alpha and Beta actions.",
                  },
                },
              ],
            }),
        });
      }
    });

    const progressUpdates: HarnessProgressUpdate[] = [];

    const result = await executeHarnessTurn({
      model: "gpt-5.4-mini",
      openAiApiKey: "test-openai-key",
      messages: [{ role: "user", text: "Run alpha then beta" }],
      tools: [dummyToolA, dummyToolB],
      context: mockContext,
      onProgress: (update) => progressUpdates.push(update),
    });

    expect(result.reply).toBe("Completed both Alpha and Beta actions.");
    expect(result.executedTools).toHaveLength(2);

    expect(result.executedTools[0].name).toBe("tool_alpha");
    expect(result.executedTools[0].turn).toBe(1);
    expect(result.executedTools[0].step).toBe(1);

    expect(result.executedTools[1].name).toBe("tool_beta");
    expect(result.executedTools[1].turn).toBe(2);
    expect(result.executedTools[1].step).toBe(2);

    expect(result.debugInfo).toBeDefined();
    expect(result.debugInfo?.provider).toBe("openai");
    expect(result.debugInfo?.model).toBe("gpt-5.4-mini");
    expect(result.debugInfo?.totalTurns).toBe(3);
    expect(result.debugInfo?.totalSteps).toBe(2);
    expect(result.debugInfo?.turns).toHaveLength(3);
    expect(result.debugInfo?.turns[0].modelResponse.toolCalls[0].name).toBe(
      "tool_alpha",
    );
    expect(result.debugInfo?.turns[1].modelResponse.toolCalls[0].name).toBe(
      "tool_beta",
    );
    expect(result.debugInfo?.turns[2].modelResponse.text).toBe(
      "Completed both Alpha and Beta actions.",
    );

    expect(
      progressUpdates.some(
        (p) => p.status === "executing_tool" && p.toolName === "tool_alpha",
      ),
    ).toBe(true);
    expect(
      progressUpdates.some(
        (p) => p.status === "executing_tool" && p.toolName === "tool_beta",
      ),
    ).toBe(true);
    expect(
      progressUpdates
        .filter((p) => p.status === "executing_tool")
        .map((p) => p.message),
    ).toEqual(["Using tool alpha...", "Using tool beta..."]);
  });

  it("handles multi-turn tool calling with Anthropic Claude", async () => {
    const dummyTool: AgentTool = {
      name: "tool_gamma",
      description: "Gamma tool",
      parameters: { type: "object", properties: {} },
      execute: vi
        .fn()
        .mockResolvedValue({ success: true, message: "Gamma done" }),
    };

    let fetchCallCount = 0;
    global.fetch = vi.fn().mockImplementation(() => {
      fetchCallCount++;
      if (fetchCallCount === 1) {
        // Round 1: Claude emits tool_use
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: [
                {
                  type: "tool_use",
                  id: "toolu_123",
                  name: "tool_gamma",
                  input: { setting: 42 },
                },
              ],
            }),
        });
      } else {
        // Round 2: Claude responds with text
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              content: [{ type: "text", text: "Gamma has completed." }],
            }),
        });
      }
    });

    const result = await executeHarnessTurn({
      model: "claude-sonnet-4-6",
      claudeApiKey: "test-claude-key",
      messages: [{ role: "user", text: "Execute gamma" }],
      tools: [dummyTool],
      context: mockContext,
    });

    expect(result.reply).toBe("Gamma has completed.");
    expect(result.executedTools).toHaveLength(1);
    expect(result.executedTools[0].name).toBe("tool_gamma");
    expect(result.executedTools[0].turn).toBe(1);
    expect(result.executedTools[0].step).toBe(1);
  });

  describe("Action Confirmation Infrastructure", () => {
    it("executes state-mutating tool when user approves confirmation", async () => {
      const executeMock = vi
        .fn()
        .mockResolvedValue({ success: true, message: "Changed time course" });
      const toolWithState: AgentTool = {
        name: "configure_time_course",
        description: "Configure time course",
        mutatesState: true,
        describeAction: (args) => `Change time course to ${args.endTime}s`,
        parameters: { type: "object", properties: {} },
        execute: executeMock,
      };

      let fetchCallCount = 0;
      global.fetch = vi.fn().mockImplementation(() => {
        fetchCallCount++;
        if (fetchCallCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                choices: [
                  {
                    message: {
                      role: "assistant",
                      content: null,
                      tool_calls: [
                        {
                          id: "call_time",
                          type: "function",
                          function: {
                            name: "configure_time_course",
                            arguments: '{"endTime": 100}',
                          },
                        },
                      ],
                    },
                  },
                ],
              }),
          });
        } else {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                choices: [
                  {
                    message: {
                      role: "assistant",
                      content: "Time course configured to 100s.",
                    },
                  },
                ],
              }),
          });
        }
      });

      const confirmMock = vi.fn().mockResolvedValue(true);

      const result = await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "test-key",
        messages: [{ role: "user", text: "Simulate for 100s" }],
        tools: [toolWithState],
        context: mockContext,
        requireConfirmation: true,
        onConfirmAction: confirmMock,
      });

      expect(confirmMock).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: "configure_time_course",
          description: "Change time course to 100s",
        }),
      );
      expect(executeMock).toHaveBeenCalled();
      expect(result.executedTools[0].result.success).toBe(true);
    });

    it("cancels execution when user rejects confirmation", async () => {
      const executeMock = vi.fn();
      const toolWithState: AgentTool = {
        name: "configure_time_course",
        description: "Configure time course",
        mutatesState: true,
        describeAction: (args) => `Change time course to ${args.endTime}s`,
        parameters: { type: "object", properties: {} },
        execute: executeMock,
      };

      let fetchCallCount = 0;
      global.fetch = vi.fn().mockImplementation(() => {
        fetchCallCount++;
        if (fetchCallCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                choices: [
                  {
                    message: {
                      role: "assistant",
                      content: null,
                      tool_calls: [
                        {
                          id: "call_time",
                          type: "function",
                          function: {
                            name: "configure_time_course",
                            arguments: '{"endTime": 100}',
                          },
                        },
                      ],
                    },
                  },
                ],
              }),
          });
        } else {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                choices: [
                  {
                    message: {
                      role: "assistant",
                      content: "I cancelled the time course change.",
                    },
                  },
                ],
              }),
          });
        }
      });

      const confirmMock = vi.fn().mockResolvedValue(false);

      const result = await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "test-key",
        messages: [{ role: "user", text: "Simulate for 100s" }],
        tools: [toolWithState],
        context: mockContext,
        requireConfirmation: true,
        onConfirmAction: confirmMock,
      });

      expect(confirmMock).toHaveBeenCalled();
      // Tool execute should NOT have been called!
      expect(executeMock).not.toHaveBeenCalled();
      expect(result.executedTools[0].result.success).toBe(false);
      expect(result.executedTools[0].result.error).toBe("USER_DECLINED_ACTION");
      expect(result.reply).toBe("I cancelled the time course change.");
    });

    it("passes detailed property changes and consequences to onConfirmAction", async () => {
      const executeMock = vi
        .fn()
        .mockResolvedValue({ success: true, message: "OK" });
      const detailedTool: AgentTool = {
        name: "configure_time_course",
        description: "Configure time course",
        mutatesState: true,
        describeAction: (args) => `Change time course to ${args.endTime}s`,
        describeChanges: (args) => ({
          summary: `Change time course to ${args.endTime}s`,
          changes: [
            {
              field: "End Time",
              currentValue: "10s",
              proposedValue: `${args.endTime}s`,
            },
          ],
          consequences: ["Re-runs ODE simulation"],
        }),
        parameters: { type: "object", properties: {} },
        execute: executeMock,
      };

      global.fetch = vi.fn().mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "call_tc",
                        type: "function",
                        function: {
                          name: "configure_time_course",
                          arguments: '{"endTime": 50}',
                        },
                      },
                    ],
                  },
                },
              ],
            }),
        }),
      );

      const confirmMock = vi.fn().mockResolvedValue(false);

      await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "test-key",
        messages: [{ role: "user", text: "Set end time to 50" }],
        tools: [detailedTool],
        context: mockContext,
        onConfirmAction: confirmMock,
      });

      expect(confirmMock).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: "configure_time_course",
          description: "Change time course to 50s",
          changes: [
            { field: "End Time", currentValue: "10s", proposedValue: "50s" },
          ],
          consequences: ["Re-runs ODE simulation"],
        }),
      );
    });

    it("preserves revertData and change details in executedTools when confirmation is disabled", async () => {
      const executeMock = vi
        .fn()
        .mockResolvedValue({ success: true, message: "OK" });
      const detailedTool: AgentTool = {
        name: "configure_time_course",
        description: "Configure time course",
        mutatesState: true,
        describeAction: (args) => `Change time course to ${args.endTime}s`,
        describeChanges: (args) => ({
          summary: `Change time course to ${args.endTime}s`,
          changes: [
            {
              field: "End Time",
              currentValue: "10s",
              proposedValue: `${args.endTime}s`,
            },
          ],
          consequences: ["Re-runs ODE simulation"],
        }),
        getRevertData: () => ({ previousEndTime: 10 }),
        parameters: { type: "object", properties: {} },
        execute: executeMock,
      };

      let fetchCount = 0;
      global.fetch = vi.fn().mockImplementation(() => {
        fetchCount++;
        if (fetchCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                choices: [
                  {
                    message: {
                      role: "assistant",
                      content: null,
                      tool_calls: [
                        {
                          id: "call_tc_unconfirmed",
                          type: "function",
                          function: {
                            name: "configure_time_course",
                            arguments: '{"endTime": 80}',
                          },
                        },
                      ],
                    },
                  },
                ],
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: "Configured without modal confirmation.",
                  },
                },
              ],
            }),
        });
      });

      const confirmMock = vi.fn();

      const result = await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "test-key",
        messages: [{ role: "user", text: "Set end time to 80" }],
        tools: [detailedTool],
        context: mockContext,
        requireConfirmation: false,
        onConfirmAction: confirmMock,
      });

      expect(confirmMock).not.toHaveBeenCalled();
      expect(executeMock).toHaveBeenCalled();
      expect(result.executedTools).toHaveLength(1);
      const executed = result.executedTools[0];
      expect(executed.name).toBe("configure_time_course");
      expect(executed.description).toBe("Change time course to 80s");
      expect(executed.revertData).toEqual({ previousEndTime: 10 });
      expect(executed.changes).toEqual([
        { field: "End Time", currentValue: "10s", proposedValue: "80s" },
      ]);
      expect(executed.consequences).toEqual(["Re-runs ODE simulation"]);
    });

    it("accumulates and reports token usage across turns in debugInfo", async () => {
      let callCount = 0;
      global.fetch = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                choices: [
                  {
                    message: {
                      role: "assistant",
                      content: null,
                      tool_calls: [
                        {
                          id: "call_a",
                          type: "function",
                          function: { name: "tool_alpha", arguments: "{}" },
                        },
                      ],
                    },
                  },
                ],
                usage: {
                  prompt_tokens: 100,
                  completion_tokens: 25,
                  total_tokens: 125,
                  prompt_tokens_details: { cached_tokens: 10 },
                },
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: "Done processing.",
                  },
                },
              ],
              usage: {
                prompt_tokens: 150,
                completion_tokens: 30,
                total_tokens: 180,
                prompt_tokens_details: { cached_tokens: 15 },
              },
            }),
        });
      });

      const dummyTool: AgentTool = {
        name: "tool_alpha",
        description: "Test tool",
        parameters: { type: "object", properties: {} },
        execute: () => ({ success: true, message: "OK" }),
      };

      const result = await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "test-key",
        messages: [{ role: "user", text: "Run analysis" }],
        tools: [dummyTool],
        context: mockContext,
        requireConfirmation: false,
      });

      expect(result.debugInfo?.usage).toEqual({
        promptTokens: 250,
        completionTokens: 55,
        totalTokens: 305,
        cachedTokens: 25,
      });
      expect(result.debugInfo?.turns[0].usage).toEqual({
        promptTokens: 100,
        completionTokens: 25,
        totalTokens: 125,
        cachedTokens: 10,
      });
      expect(result.debugInfo?.turns[1].usage).toEqual({
        promptTokens: 150,
        completionTokens: 30,
        totalTokens: 180,
        cachedTokens: 15,
      });
    });

    it("populates OpenAI metadata including created timestamp, deployed model, and reasoning tokens", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            created: 1715000000,
            model: "gpt-4o-2024-08-06",
            choices: [
              {
                message: {
                  role: "assistant",
                  content: "Detailed response with reasoning.",
                },
              },
            ],
            usage: {
              prompt_tokens: 120,
              completion_tokens: 80,
              total_tokens: 200,
              prompt_tokens_details: { cached_tokens: 20 },
              completion_tokens_details: { reasoning_tokens: 45 },
            },
          }),
      });

      const result = await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "test-key",
        messages: [{ role: "user", text: "Complex reasoning question" }],
        context: mockContext,
        requireConfirmation: false,
      });

      expect(result.timestamp).toBe(1715000000 * 1000);
      expect(result.model).toBe("gpt-4o-2024-08-06");
      expect(result.usage).toEqual({
        promptTokens: 120,
        completionTokens: 80,
        totalTokens: 200,
        cachedTokens: 20,
        reasoningTokens: 45,
      });
      expect(result.debugInfo?.timestamp).toBe(1715000000 * 1000);
      expect(result.debugInfo?.model).toBe("gpt-4o-2024-08-06");
      expect(result.debugInfo?.turns[0].timestamp).toBe(1715000000 * 1000);
      expect(result.debugInfo?.turns[0].model).toBe("gpt-4o-2024-08-06");
      expect(typeof result.debugInfo?.turns[0].durationMs).toBe("number");
      expect(result.debugInfo?.turns[0].usage?.reasoningTokens).toBe(45);
    });

    it("populates Anthropic Claude metadata including Date header timestamp, model, and cached/uncached prompt tokens", async () => {
      const mockDateHeader = "Tue, 10 Nov 2026 12:00:00 GMT";
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        headers: {
          get: (name: string) =>
            name.toLowerCase() === "date" ? mockDateHeader : null,
        },
        json: () =>
          Promise.resolve({
            model: "claude-3-5-sonnet-20241022",
            content: [{ type: "text", text: "Claude response." }],
            usage: {
              input_tokens: 80,
              cache_read_input_tokens: 120,
              cache_creation_input_tokens: 30,
              output_tokens: 40,
            },
          }),
      });

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "test-claude-key",
        messages: [{ role: "user", text: "Claude prompt caching question" }],
        context: mockContext,
      });

      const expectedTimestamp = Date.parse(mockDateHeader);
      expect(result.timestamp).toBe(expectedTimestamp);
      expect(result.model).toBe("claude-3-5-sonnet-20241022");
      expect(result.usage).toEqual({
        promptTokens: 230,
        completionTokens: 40,
        totalTokens: 270,
        cachedTokens: 120,
      });
      expect(result.debugInfo?.timestamp).toBe(expectedTimestamp);
      expect(result.debugInfo?.model).toBe("claude-3-5-sonnet-20241022");
      expect(result.debugInfo?.turns[0].timestamp).toBe(expectedTimestamp);
      expect(result.debugInfo?.turns[0].model).toBe(
        "claude-3-5-sonnet-20241022",
      );
      expect(typeof result.debugInfo?.turns[0].durationMs).toBe("number");
    });

    it("uses the OpenAI Responses API (POST /v1/responses) with native input/output schemas", async () => {
      let callCount = 0;
      const fetchCalls: Array<{
        url: string;
        body: Record<string, unknown>;
      }> = [];

      global.fetch = vi
        .fn()
        .mockImplementation(
          (url: string | URL | Request, opts?: RequestInit) => {
            callCount++;
            const urlString =
              typeof url === "string"
                ? url
                : url instanceof URL
                  ? url.toString()
                  : "https://api.openai.com/v1/responses";
            const parsedBody = JSON.parse(
              typeof opts?.body === "string" ? opts.body : "{}",
            ) as Record<string, unknown>;
            fetchCalls.push({ url: urlString, body: parsedBody });
            if (callCount === 1) {
              // Turn 1: Model emits function_call item
              return Promise.resolve({
                ok: true,
                json: () =>
                  Promise.resolve({
                    id: "resp_001",
                    created_at: 1762780000,
                    model: "gpt-5.4-mini-2026",
                    output: [
                      {
                        id: "fc_item_1",
                        type: "function_call",
                        call_id: "call_abc123",
                        name: "tool_alpha",
                        arguments: '{"param": 42}',
                      },
                    ],
                    usage: {
                      input_tokens: 85,
                      output_tokens: 35,
                      total_tokens: 120,
                      input_tokens_details: { cached_tokens: 15 },
                      output_tokens_details: { reasoning_tokens: 20 },
                    },
                  }),
              });
            } else {
              // Turn 2: Model returns message output
              return Promise.resolve({
                ok: true,
                json: () =>
                  Promise.resolve({
                    id: "resp_002",
                    created_at: 1762780005,
                    model: "gpt-5.4-mini-2026",
                    output: [
                      {
                        id: "msg_item_1",
                        type: "message",
                        role: "assistant",
                        content: [
                          {
                            type: "output_text",
                            text: "Tool alpha completed with param 42.",
                          },
                        ],
                      },
                    ],
                    output_text: "Tool alpha completed with param 42.",
                    usage: {
                      input_tokens: 140,
                      output_tokens: 25,
                      total_tokens: 165,
                      input_tokens_details: { cached_tokens: 20 },
                    },
                  }),
              });
            }
          },
        );

      const dummyTool: AgentTool = {
        name: "tool_alpha",
        description: "Executes alpha action",
        parameters: {
          type: "object",
          properties: { param: { type: "number" } },
        },
        execute: () => ({ success: true, message: "Alpha done" }),
      };

      const result = await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "sk-test-openai",
        messages: [{ role: "user", text: "Execute alpha with 42" }],
        tools: [dummyTool],
        context: mockContext,
        requireConfirmation: false,
      });

      // 1. Verify URL is https://api.openai.com/v1/responses
      expect(fetchCalls[0].url).toBe("https://api.openai.com/v1/responses");
      expect(fetchCalls[1].url).toBe("https://api.openai.com/v1/responses");

      // 2. Verify payload structure in round 1
      expect(fetchCalls[0].body.model).toBe("gpt-5.4-mini");
      expect(fetchCalls[0].body.instructions).toBeDefined();
      expect(fetchCalls[0].body.max_output_tokens).toBe(16384);
      expect(fetchCalls[0].body.tools).toEqual([
        {
          type: "function",
          name: "tool_alpha",
          description: "Executes alpha action",
          parameters: {
            type: "object",
            properties: { param: { type: "number" } },
          },
        },
      ]);
      const firstInput = fetchCalls[0].body.input as Array<
        Record<string, unknown>
      >;
      expect(firstInput[0].role).toBe("user");

      // 3. Verify payload structure in round 2 has function_call_output
      const secondInput = fetchCalls[1].body.input as Array<
        Record<string, unknown>
      >;
      const toolOutputItem = secondInput.find(
        (i) => i.type === "function_call_output",
      );
      expect(toolOutputItem).toBeDefined();
      expect(toolOutputItem?.call_id).toBe("call_abc123");
      const parsedOutput = JSON.parse(
        typeof toolOutputItem?.output === "string"
          ? toolOutputItem.output
          : "{}",
      ) as Record<string, unknown>;
      expect(parsedOutput.success).toBe(true);

      // 4. Verify aggregated results and metadata
      expect(result.reply).toBe("Tool alpha completed with param 42.");
      expect(result.timestamp).toBe(1762780005 * 1000);
      expect(result.model).toBe("gpt-5.4-mini-2026");
      expect(result.usage).toEqual({
        promptTokens: 225, // 85 + 140
        completionTokens: 60, // 35 + 25
        totalTokens: 285,
        cachedTokens: 35, // 15 + 20
        reasoningTokens: 20,
      });
      expect(result.debugInfo?.totalTurns).toBe(2);
      expect(result.debugInfo?.totalSteps).toBe(1);
    });
  });

  describe("Harness safety guards", () => {
    type FetchBody = Record<string, any>;

    /** Mocks fetch with a queue of JSON bodies (or Errors to reject with). */
    const mockFetchSequence = (responses: Array<FetchBody | Error>) => {
      const bodies: FetchBody[] = [];
      let i = 0;
      global.fetch = vi
        .fn()
        .mockImplementation((_url: string, init: { body: string }) => {
          bodies.push(JSON.parse(init.body) as FetchBody);
          const next = responses[Math.min(i++, responses.length - 1)];
          if (next instanceof Error) return Promise.reject(next);
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(next),
          });
        });
      return bodies;
    };

    const claudeToolUse = (name: string, input: FetchBody = {}) => ({
      content: [{ type: "tool_use", id: "toolu_1", name, input }],
      stop_reason: "tool_use",
    });
    const claudeText = (text: string) => ({
      content: [{ type: "text", text }],
      stop_reason: "end_turn",
    });

    it("should answer an unknown tool call with UNKNOWN_TOOL instead of leaving it orphaned (Anthropic)", async () => {
      const bodies = mockFetchSequence([
        claudeToolUse("made_up_tool"),
        claudeText("Sorry, let me try something else."),
      ]);
      const realTool: AgentTool = {
        name: "real_tool",
        description: "Real",
        parameters: { type: "object", properties: {} },
        execute: vi.fn(),
      };

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "do it" }],
        tools: [realTool],
        context: mockContext,
      });

      expect(result.reply).toBe("Sorry, let me try something else.");
      expect(result.executedTools[0].result.error).toBe("UNKNOWN_TOOL");
      const toolResultMsg = (bodies[1].messages as unknown[]).at(-1) as {
        content: Array<{ tool_use_id: string; content: string }>;
      };
      expect(toolResultMsg.content[0].tool_use_id).toBe("toolu_1");
      expect(toolResultMsg.content[0].content).toContain("real_tool");
    });

    it("should not claim success when the round limit is hit and every action failed", async () => {
      mockFetchSequence([claudeToolUse("made_up_tool")]);

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "do it" }],
        tools: [],
        context: mockContext,
        maxTurns: 2,
      });

      expect(result.executedTools).toHaveLength(2);
      expect(result.reply).not.toBe("Actions executed successfully.");
      expect(result.reply).toContain("No actions were completed");
    });

    it("should allow 10 rounds by default", async () => {
      mockFetchSequence([claudeToolUse("made_up_tool")]);

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "do it" }],
        tools: [],
        context: mockContext,
      });

      expect(result.executedTools).toHaveLength(10);
    });

    it("should answer an unknown tool call with a function_call_output (OpenAI)", async () => {
      const bodies = mockFetchSequence([
        {
          output: [
            {
              type: "function_call",
              call_id: "call_x",
              name: "made_up_tool",
              arguments: "{}",
            },
          ],
        },
        { output_text: "Done." },
      ]);

      await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "k",
        messages: [{ role: "user", text: "do it" }],
        tools: [],
        context: mockContext,
      });

      const outputs = (bodies[1].input as FetchBody[]).filter(
        (item) => item.type === "function_call_output",
      );
      expect(outputs).toHaveLength(1);
      expect(outputs[0].call_id).toBe("call_x");
      expect(outputs[0].output).toContain("UNKNOWN_TOOL");
    });

    it("should reject invalid input before asking the user to confirm", async () => {
      mockFetchSequence([claudeToolUse("guarded_tool"), claudeText("ok")]);
      const execute = vi.fn();
      const confirm = vi.fn().mockResolvedValue(true);
      const guardedTool: AgentTool = {
        name: "guarded_tool",
        description: "Guarded",
        mutatesState: true,
        parameters: { type: "object", properties: {} },
        validate: () => ({
          success: false,
          message: "bad species",
          error: "UNKNOWN_SPECIES",
        }),
        execute,
      };

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "plot P_1" }],
        tools: [guardedTool],
        context: mockContext,
        requireConfirmation: true,
        onConfirmAction: confirm,
      });

      expect(confirm).not.toHaveBeenCalled();
      expect(execute).not.toHaveBeenCalled();
      expect(result.executedTools[0].result.error).toBe("UNKNOWN_SPECIES");
    });

    it("should not execute tool calls from a response cut off by the token limit", async () => {
      mockFetchSequence([
        {
          ...claudeToolUse("update_model", { modelCode: "A -> B; k1*" }),
          stop_reason: "max_tokens",
        },
        claudeText("I'll keep it shorter."),
      ]);
      const execute = vi.fn();
      const tool: AgentTool = {
        name: "update_model",
        description: "Update",
        mutatesState: true,
        parameters: { type: "object", properties: {} },
        execute,
      };

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "rewrite" }],
        tools: [tool],
        context: mockContext,
        requireConfirmation: false,
      });

      expect(execute).not.toHaveBeenCalled();
      expect(result.executedTools[0].result.error).toBe("OUTPUT_TRUNCATED");
    });

    it("should return already-executed tools with revert data when a later round fails", async () => {
      mockFetchSequence([
        claudeToolUse("mutating_tool"),
        new Error("Anthropic error (429): rate limited"),
      ]);
      const tool: AgentTool = {
        name: "mutating_tool",
        description: "Mutates",
        mutatesState: true,
        parameters: { type: "object", properties: {} },
        getRevertData: () => ({ previous: 1 }),
        execute: vi.fn().mockResolvedValue({ success: true, message: "ok" }),
      };

      const error = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "change it" }],
        tools: [tool],
        context: mockContext,
        requireConfirmation: false,
      }).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(HarnessTurnError);
      const partial = (error as HarnessTurnError).partial;
      expect((error as Error).message).toContain("429");
      expect(partial.executedTools).toHaveLength(1);
      expect(partial.executedTools[0].revertData).toEqual({ previous: 1 });
    });

    it("should rethrow the original error when nothing has executed yet", async () => {
      mockFetchSequence([new Error("Anthropic error (401): bad key")]);

      const error = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "hi" }],
        tools: [],
        context: mockContext,
      }).catch((e: unknown) => e);

      expect(error).not.toBeInstanceOf(HarnessTurnError);
      expect((error as Error).message).toContain("401");
    });
  });

  describe("maxOutputTokens setting", () => {
    const captureBody = (response: Record<string, unknown>) => {
      const bodies: Array<Record<string, unknown>> = [];
      global.fetch = vi
        .fn()
        .mockImplementation((_url: string, init: { body: string }) => {
          bodies.push(JSON.parse(init.body) as Record<string, unknown>);
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(response),
          });
        });
      return bodies;
    };

    it("should send only the Claude limit as max_tokens to Anthropic", async () => {
      const bodies = captureBody({ content: [{ type: "text", text: "hi" }] });
      await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "hi" }],
        tools: [],
        context: mockContext,
        maxOutputTokens: { anthropic: 4000, openai: 99999 },
      });
      expect(bodies[0].max_tokens).toBe(4000);
    });

    it("should send only the OpenAI limit as max_output_tokens to OpenAI", async () => {
      const bodies = captureBody({ output_text: "hi" });
      await executeHarnessTurn({
        model: "gpt-5.4-mini",
        openAiApiKey: "k",
        messages: [{ role: "user", text: "hi" }],
        tools: [],
        context: mockContext,
        maxOutputTokens: { anthropic: 1111, openai: 32000 },
      });
      expect(bodies[0].max_output_tokens).toBe(32000);
    });

    it("should fall back to the adapter default when that provider's limit is null", async () => {
      const bodies = captureBody({ content: [{ type: "text", text: "hi" }] });
      await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "hi" }],
        tools: [],
        context: mockContext,
        maxOutputTokens: { anthropic: null, openai: 32000 },
      });
      expect(bodies[0].max_tokens).toBe(8192);
    });

    it("should mark the system prompt and conversation tail for prompt caching on Claude", async () => {
      const bodies = captureBody({ content: [{ type: "text", text: "hi" }] });
      await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "hi" }],
        tools: [],
        context: mockContext,
      });
      expect(bodies[0].cache_control).toEqual({ type: "ephemeral" });
      expect(bodies[0].system).toEqual([
        expect.objectContaining({
          type: "text",
          text: expect.any(String) as unknown,
          cache_control: { type: "ephemeral" },
        }),
      ]);
    });
  });
  describe("Gemini provider", () => {
    let geminiTool: AgentTool;
    beforeEach(() => {
      geminiTool = makeGeminiTool();
    });
    const makeGeminiTool = (): AgentTool => ({
      name: "configure_time_course",
      description: "Configure",
      mutatesState: true,
      parameters: {
        type: "object",
        properties: { endTime: { type: "number" } },
        required: ["endTime"],
      },
      execute: vi
        .fn()
        .mockResolvedValue({ success: true, message: "Set to 150s" }),
    });

    interface GeminiTestPart {
      text?: string;
      thoughtSignature?: string;
      functionResponse?: {
        name: string;
        id?: string;
        response: Record<string, unknown>;
      };
    }
    interface GeminiRequestBody {
      contents: Array<{ role: string; parts: GeminiTestPart[] }>;
      generationConfig: { maxOutputTokens: number };
      systemInstruction: { parts: Array<{ text: string }> };
      tools: Array<{
        functionDeclarations: Array<{
          name: string;
          parametersJsonSchema: { required?: string[] };
        }>;
      }>;
    }

    const mockGemini = (responses: Array<Record<string, unknown>>) => {
      const calls: Array<{
        url: string;
        headers: Record<string, string>;
        body: GeminiRequestBody;
      }> = [];
      let i = 0;
      global.fetch = vi
        .fn()
        .mockImplementation(
          (
            url: string,
            init: { body: string; headers: Record<string, string> },
          ) => {
            calls.push({
              url,
              headers: init.headers,
              body: JSON.parse(init.body) as GeminiRequestBody,
            });
            const next = responses[Math.min(i++, responses.length - 1)];
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve(next),
            });
          },
        );
      return calls;
    };

    const functionCallTurn = (withId: boolean) => ({
      candidates: [
        {
          content: {
            role: "model",
            parts: [
              { text: "thinking...", thought: true },
              {
                functionCall: {
                  name: "configure_time_course",
                  args: { endTime: 150 },
                  ...(withId ? { id: "fc_1" } : {}),
                },
                thoughtSignature: "sig-abc",
              },
            ],
          },
          finishReason: "STOP",
        },
      ],
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 20,
        thoughtsTokenCount: 30,
        cachedContentTokenCount: 40,
        totalTokenCount: 150,
      },
      modelVersion: "gemini-4-hydrogen-001",
    });

    const textTurn = (text: string) => ({
      candidates: [
        {
          content: { role: "model", parts: [{ text }] },
          finishReason: "STOP",
        },
      ],
    });

    it("should run a tool round-trip with generateContent and preserve thought signatures", async () => {
      const calls = mockGemini([
        functionCallTurn(true),
        textTurn("Simulated for 150 seconds."),
      ]);

      const result = await executeHarnessTurn({
        model: "gemini-4-hydrogen",
        geminiApiKey: "g-key",
        messages: [{ role: "user", text: "simulate 150s" }],
        tools: [geminiTool],
        context: mockContext,
        requireConfirmation: false,
        maxOutputTokens: { google: 9000, openai: 1 },
      });

      expect(result.reply).toBe("Simulated for 150 seconds.");
      expect(result.debugInfo?.provider).toBe("google");
      expect(geminiTool.execute).toHaveBeenCalledWith(
        { endTime: 150 },
        mockContext,
      );

      // Request shape
      expect(calls[0].url).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
      );
      expect(calls[0].headers["x-goog-api-key"]).toBe("g-key");
      expect(calls[0].body.generationConfig.maxOutputTokens).toBe(9000);
      expect(calls[0].body.systemInstruction.parts[0].text).toContain(
        "WebIridium",
      );
      const decl = calls[0].body.tools[0].functionDeclarations[0];
      expect(decl.name).toBe("configure_time_course");
      expect(decl.parametersJsonSchema.required).toEqual(["endTime"]);
      expect(calls[0].body.contents[0].role).toBe("user");
      expect(calls[0].body.contents[0].parts[0].text).toContain(
        "[LIVE APPLICATION STATE AT TIME OF REQUEST]",
      );

      // Second request: model turn re-sent verbatim, then the function result
      const contents = calls[1].body.contents;
      const modelTurn = contents[contents.length - 2];
      expect(modelTurn.role).toBe("model");
      expect(modelTurn.parts[1].thoughtSignature).toBe("sig-abc");
      const resultTurn = contents[contents.length - 1];
      expect(resultTurn.role).toBe("user");
      const fr = resultTurn.parts[0].functionResponse;
      expect(fr?.name).toBe("configure_time_course");
      expect(fr?.id).toBe("fc_1");
      expect(fr?.response.success).toBe(true);

      // Usage: thinking tokens count as output
      const firstTurnUsage = result.debugInfo?.turns[0].usage;
      expect(firstTurnUsage).toEqual({
        promptTokens: 100,
        completionTokens: 50,
        totalTokens: 150,
        cachedTokens: 40,
        reasoningTokens: 30,
      });
      expect(result.debugInfo?.turns[0].model).toBe("gemini-4-hydrogen-001");
    });

    it("should omit the functionResponse id when Gemini did not supply one", async () => {
      const calls = mockGemini([functionCallTurn(false), textTurn("done")]);
      await executeHarnessTurn({
        model: "gemini-3.8-flash",
        geminiApiKey: "g-key",
        messages: [{ role: "user", text: "go" }],
        tools: [geminiTool],
        context: mockContext,
        requireConfirmation: false,
      });
      const contents = calls[1].body.contents;
      const fr = contents[contents.length - 1].parts[0].functionResponse;
      expect(fr?.name).toBe("configure_time_course");
      expect(fr).not.toHaveProperty("id");
      // Default output budget when no limit is configured
      expect(calls[0].body.generationConfig.maxOutputTokens).toBe(16384);
    });

    it("should not execute calls from a Gemini reply cut off at MAX_TOKENS", async () => {
      const truncated = functionCallTurn(true);
      truncated.candidates[0].finishReason = "MAX_TOKENS";
      mockGemini([truncated, textTurn("retrying")]);
      const execute = vi.fn();

      const result = await executeHarnessTurn({
        model: "gemini-4-hydrogen",
        geminiApiKey: "g-key",
        messages: [{ role: "user", text: "go" }],
        tools: [{ ...geminiTool, execute }],
        context: mockContext,
        requireConfirmation: false,
      });

      expect(execute).not.toHaveBeenCalled();
      expect(result.executedTools[0].result.error).toBe("OUTPUT_TRUNCATED");
    });

    it("should require a Gemini API key", async () => {
      await expect(
        executeHarnessTurn({
          model: "gemini-4-hydrogen",
          openAiApiKey: "sk-x",
          messages: [{ role: "user", text: "hi" }],
          tools: [],
          context: mockContext,
        }),
      ).rejects.toThrow(/Gemini API key is missing/);
    });
  });
  describe("multiple tool calls in one reply", () => {
    type Body = { messages: Array<{ role: string; content: unknown }> };

    const mockClaude = (responses: Array<Record<string, unknown>>) => {
      const bodies: Body[] = [];
      let i = 0;
      global.fetch = vi
        .fn()
        .mockImplementation((_url: string, init: { body: string }) => {
          bodies.push(JSON.parse(init.body) as Body);
          const next = responses[Math.min(i++, responses.length - 1)];
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(next),
          });
        });
      return bodies;
    };

    const batchReply = (names: string[]) => ({
      content: names.map((name, i) => ({
        type: "tool_use",
        id: `toolu_${i + 1}`,
        name,
        input: {},
      })),
      stop_reason: "tool_use",
    });
    const textReply = (text: string) => ({
      content: [{ type: "text", text }],
      stop_reason: "end_turn",
    });

    const makeTool = (
      name: string,
      opts: { fails?: boolean; invalid?: boolean } = {},
    ): AgentTool => ({
      name,
      description: name,
      mutatesState: true,
      parameters: { type: "object", properties: {} },
      ...(opts.invalid
        ? {
            validate: () => ({
              success: false,
              message: "bad input",
              error: "UNKNOWN_SPECIES",
            }),
          }
        : {}),
      execute: vi
        .fn()
        .mockResolvedValue(
          opts.fails
            ? { success: false, message: "boom", error: "SIMULATION_FAILED" }
            : { success: true, message: `${name} done` },
        ),
    });

    const lastToolResults = (body: Body) =>
      body.messages.at(-1)!.content as Array<{
        tool_use_id: string;
        content: string;
      }>;

    it("should run every call in order when all succeed", async () => {
      const bodies = mockClaude([
        batchReply(["tool_a", "tool_b", "tool_c"]),
        textReply("All done."),
      ]);
      const tools = ["tool_a", "tool_b", "tool_c"].map((n) => makeTool(n));

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "do three things" }],
        tools,
        context: mockContext,
        requireConfirmation: false,
      });

      tools.forEach((t) => expect(t.execute).toHaveBeenCalledTimes(1));
      expect(result.executedTools.map((t) => t.result.success)).toEqual([
        true,
        true,
        true,
      ]);
      expect(lastToolResults(bodies[1])).toHaveLength(3);
    });

    it("should skip the rest of the batch after a failed call and report it to the model", async () => {
      const bodies = mockClaude([
        batchReply(["tool_a", "tool_b", "tool_c"]),
        textReply("tool_b failed, fixing it."),
      ]);
      const toolA = makeTool("tool_a");
      const toolB = makeTool("tool_b", { fails: true });
      const toolC = makeTool("tool_c");

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "do three things" }],
        tools: [toolA, toolB, toolC],
        context: mockContext,
        requireConfirmation: false,
      });

      expect(toolA.execute).toHaveBeenCalledTimes(1);
      expect(toolB.execute).toHaveBeenCalledTimes(1);
      expect(toolC.execute).not.toHaveBeenCalled();

      const [a, b, c] = result.executedTools;
      expect(a.result.success).toBe(true);
      expect(b.result.error).toBe("SIMULATION_FAILED");
      expect(c.result.error).toBe(SKIPPED_AFTER_FAILURE);
      expect(c.result.message).toContain("tool_b");
      expect(c.revertData).toBeUndefined();

      // The model gets a result for every call, including the skipped one
      const sent = lastToolResults(bodies[1]);
      expect(sent.map((r) => r.tool_use_id)).toEqual([
        "toolu_1",
        "toolu_2",
        "toolu_3",
      ]);
      expect(sent[1].content).toContain("SIMULATION_FAILED");
      expect(sent[2].content).toContain(SKIPPED_AFTER_FAILURE);
      expect(result.reply).toBe("tool_b failed, fixing it.");
    });

    it("should stop the batch when a call fails validation, without asking to confirm the rest", async () => {
      mockClaude([batchReply(["tool_a", "tool_b"]), textReply("ok")]);
      const toolA = makeTool("tool_a", { invalid: true });
      const toolB = makeTool("tool_b");
      const confirm = vi.fn().mockResolvedValue(true);

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "go" }],
        tools: [toolA, toolB],
        context: mockContext,
        requireConfirmation: true,
        onConfirmAction: confirm,
      });

      expect(confirm).not.toHaveBeenCalled();
      expect(toolB.execute).not.toHaveBeenCalled();
      expect(result.executedTools[1].result.error).toBe(SKIPPED_AFTER_FAILURE);
    });

    it("should stop the batch when the user declines a call", async () => {
      mockClaude([batchReply(["tool_a", "tool_b"]), textReply("ok")]);
      const toolA = makeTool("tool_a");
      const toolB = makeTool("tool_b");
      const confirm = vi.fn().mockResolvedValue(false);

      const result = await executeHarnessTurn({
        model: "claude-sonnet-4-6",
        claudeApiKey: "k",
        messages: [{ role: "user", text: "go" }],
        tools: [toolA, toolB],
        context: mockContext,
        requireConfirmation: true,
        onConfirmAction: confirm,
      });

      expect(confirm).toHaveBeenCalledTimes(1);
      expect(toolA.execute).not.toHaveBeenCalled();
      expect(toolB.execute).not.toHaveBeenCalled();
      expect(result.executedTools[0].result.error).toBe("USER_DECLINED_ACTION");
      expect(result.executedTools[1].result.error).toBe(SKIPPED_AFTER_FAILURE);
    });
  });
});
