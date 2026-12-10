import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { renderWithinWorkspace } from "@/testing-utils/render";
import ChatPanel from "../ChatPanel";

// Mock scrollIntoView
window.HTMLElement.prototype.scrollIntoView = vi.fn();

describe("ChatPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const setupChatWithKey = async (openNewChat = true) => {
    await renderWithinWorkspace(<ChatPanel visible={true} />);

    await userEvent.click(screen.getByLabelText("Chat Settings"));

    const keyInput = screen.getByPlaceholderText(
      "Enter OpenAI API key (sk-...)",
    );
    await userEvent.type(keyInput, "sk-test-key");

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({}),
    });

    await userEvent.click(screen.getAllByText("Save")[0]);

    await waitFor(() => {
      expect(screen.queryByText("Verifying...")).not.toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Close settings" }),
    );

    if (openNewChat) {
      await userEvent.click(
        screen.getByRole("button", { name: /start new conversation/i }),
      );
    }
  };

  it("should display a verbose error message when API returns 401", async () => {
    await setupChatWithKey();

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve("Unauthorized"),
    });

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "Hello");

    await userEvent.click(screen.getByLabelText("Send message"));

    await waitFor(() => {
      expect(
        screen.getByText("Invalid API Key provided. (401)"),
      ).toBeInTheDocument();
    });

    const messages = screen.getAllByTestId("chat-message");
    const errorBubble = messages.find((m) =>
      within(m).queryByText("Invalid API Key provided. (401)"),
    );
    expect(errorBubble?.className).toMatch(/errorBubble/);
  });

  it("should display a verbose error message when API returns 429", async () => {
    await setupChatWithKey();

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      text: () => Promise.resolve("Too Many Requests"),
    });

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "Hello again");

    await userEvent.click(screen.getByLabelText("Send message"));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Rate limit exceeded. Please wait a moment and try again. (429)",
        ),
      ).toBeInTheDocument();
    });
  });

  it("should display generic error for unknown errors", async () => {
    await setupChatWithKey();

    global.fetch = vi.fn().mockRejectedValue(new Error("Something exploded"));

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "Boom");

    await userEvent.click(screen.getByLabelText("Send message"));

    await waitFor(() => {
      expect(screen.getByText("Error: Something exploded")).toBeInTheDocument();
    });
  });

  it("should render LaTeX as MathML with correct attributes", async () => {
    await setupChatWithKey();

    // Mock API response with LaTeX content
    const mockResponse = {
      output: [
        {
          type: "message",
          content: [
            {
              text: "Here is math: $$ E=mc^2 $$",
            },
          ],
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(mockResponse),
    });

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "Show me math");
    await userEvent.click(screen.getByLabelText("Send message"));

    await screen.findByTestId("latex-math");
  });

  it("renders debug and execution details in conversation interface", async () => {
    await setupChatWithKey();

    const mockResponse = {
      choices: [
        {
          message: {
            role: "assistant",
            content: "Model reply with full debug info",
          },
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(mockResponse),
    });

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "Debug request");
    await userEvent.click(screen.getByLabelText("Send message"));

    const matchingTexts = await screen.findAllByText(
      "Model reply with full debug info",
    );
    expect(matchingTexts.length).toBeGreaterThanOrEqual(1);

    const infoBtn = screen.getByRole("button", { name: /more information/i });
    await userEvent.click(infoBtn);

    expect(screen.getByText("Message Information")).toBeInTheDocument();
    expect(screen.getByText("Debug & Execution Details")).toBeInTheDocument();
    expect(
      screen.getByText("Assembled System Prompt & Context"),
    ).toBeInTheDocument();
  });

  it("preserves scroll position when navigating away and back to chat", async () => {
    const ChatNavigator = () => {
      const [visible, setVisible] = useState(true);
      return (
        <div>
          <button onClick={() => setVisible((prev) => !prev)}>
            Toggle Panel
          </button>
          <ChatPanel visible={visible} />
        </div>
      );
    };

    await renderWithinWorkspace(<ChatNavigator />);

    await userEvent.click(screen.getByLabelText("Chat Settings"));
    const keyInput = screen.getByPlaceholderText(
      "Enter OpenAI API key (sk-...)",
    );
    await userEvent.type(keyInput, "sk-test-key");

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({}),
    });

    await userEvent.click(screen.getAllByText("Save")[0]);
    await waitFor(() => {
      expect(screen.queryByText("Verifying...")).not.toBeInTheDocument();
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Close settings" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /start new conversation/i }),
    );

    const mockResponse = {
      choices: [
        {
          message: {
            role: "assistant",
            content: "Response with detailed content to scroll through.",
          },
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(mockResponse),
    });

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "First message");
    await userEvent.click(screen.getByLabelText("Send message"));

    await screen.findAllByText(
      "Response with detailed content to scroll through.",
    );

    const messagesEl = screen.getByTestId("chat-messages-container");
    expect(messagesEl).toBeInTheDocument();

    // Simulate user scrolling down into the message history
    Object.defineProperty(messagesEl, "scrollTop", {
      value: 350,
      writable: true,
      configurable: true,
    });
    fireEvent.scroll(messagesEl, { target: { scrollTop: 350 } });

    // Navigate away from chat (visible -> false)
    await userEvent.click(screen.getByText("Toggle Panel"));

    // Navigate back to chat (visible -> true)
    await userEvent.click(screen.getByText("Toggle Panel"));

    await waitFor(() => {
      expect(messagesEl.scrollTop).toBe(350);
    });
  });

  it("shows past conversations and an option to add a new one when the chat window is empty", async () => {
    const mockConversations = [
      {
        id: "conv-1",
        title: "Enzyme Kinetics Discussion",
        messages: [
          {
            id: "m-1",
            role: "user" as const,
            text: "Help me model Michaelis-Menten kinetics",
          },
          {
            id: "m-2",
            role: "llm" as const,
            text: "Here is the Antimony model for enzyme kinetics",
          },
        ],
        unixTimestampMs: Date.now() - 3600000,
      },
    ];
    localStorage.setItem("chat_history", JSON.stringify(mockConversations));
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));

    await renderWithinWorkspace(<ChatPanel visible={true} />);

    // Top option to start a new conversation
    expect(
      screen.getByRole("button", { name: /start new conversation/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("New Conversation")).toBeInTheDocument();

    // Startup page should NOT render the chatbox at the bottom
    expect(screen.queryByLabelText("Message input")).not.toBeInTheDocument();

    // Past conversations section
    expect(screen.getByText("Past Conversations")).toBeInTheDocument();
    expect(screen.getByText("Enzyme Kinetics Discussion")).toBeInTheDocument();

    // Clicking the past conversation loads it into the chat window
    await userEvent.click(screen.getByText("Enzyme Kinetics Discussion"));

    await waitFor(() => {
      expect(
        screen.getByText("Help me model Michaelis-Menten kinetics"),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("Here is the Antimony model for enzyme kinetics"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Message input")).toBeInTheDocument();

    // Clicking All Chats button in header returns to the startup page
    await userEvent.click(
      screen.getByRole("button", { name: /back to conversations/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("New Conversation")).toBeInTheDocument();
    });
    expect(screen.getByText("Past Conversations")).toBeInTheDocument();
    expect(screen.getByText("Enzyme Kinetics Discussion")).toBeInTheDocument();
    expect(screen.queryByLabelText("Message input")).not.toBeInTheDocument();
  });

  it("displays placeholder and focuses input when clicking New Conversation in empty view without history", async () => {
    await setupChatWithKey(false);

    expect(
      screen.getByRole("button", { name: /start new conversation/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Past Conversations")).toBeInTheDocument();
    expect(screen.getByText("No past conversations yet")).toBeInTheDocument();
    expect(screen.queryByLabelText("Message input")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: /start new conversation/i }),
    );

    const input = screen.getByLabelText("Message input");
    expect(input).toBeInTheDocument();
    expect(input).toHaveFocus();
  });

  it("shows an entry page when no API keys have been entered and unlocks on key save", async () => {
    await renderWithinWorkspace(<ChatPanel visible={true} />);

    // Entry page is rendered
    expect(screen.getByText("Welcome to WebIridium AI")).toBeInTheDocument();
    expect(screen.getByText("API Key Setup")).toBeInTheDocument();
    expect(screen.getByLabelText("OpenAI API Key")).toBeInTheDocument();
    expect(screen.getByLabelText("Claude API Key")).toBeInTheDocument();

    // Mock API verification endpoint
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({}),
    });

    // Enter and save OpenAI API key on entry page
    const openAiInput = screen.getByPlaceholderText(
      "Enter OpenAI API key (sk-...)",
    );
    await userEvent.type(openAiInput, "sk-valid-key");
    const saveButton = screen.getAllByRole("button", { name: "Save" })[0];
    await userEvent.click(saveButton);

    // Entry page transitions to startup page without message input
    await waitFor(() => {
      expect(
        screen.queryByText("Welcome to WebIridium AI"),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText("New Conversation")).toBeInTheDocument();
    expect(screen.queryByLabelText("Message input")).not.toBeInTheDocument();

    // Clicking New Conversation navigates to chat page where input is rendered
    await userEvent.click(
      screen.getByRole("button", { name: /start new conversation/i }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Message input")).toBeInTheDocument();
    });
  });

  it("shows saved conversations on entry page when no API keys are configured", async () => {
    const mockConversations = [
      {
        id: "conv-1",
        title: "Previous Simulation Discussion",
        messages: [
          { id: "m-1", role: "user" as const, text: "Show steady state" },
          {
            id: "m-2",
            role: "llm" as const,
            text: "Steady state reached at t=10",
          },
        ],
        unixTimestampMs: Date.now() - 7200000,
      },
    ];
    localStorage.setItem("chat_history", JSON.stringify(mockConversations));

    await renderWithinWorkspace(<ChatPanel visible={true} />);

    // Entry page with saved conversations section
    expect(screen.getByText("Welcome to WebIridium AI")).toBeInTheDocument();
    expect(screen.getByText("Saved Conversations")).toBeInTheDocument();
    expect(
      screen.getByText("Previous Simulation Discussion"),
    ).toBeInTheDocument();

    // Clicking saved conversation opens it
    await userEvent.click(screen.getByText("Previous Simulation Discussion"));

    await waitFor(() => {
      expect(screen.getByText("Show steady state")).toBeInTheDocument();
    });
    expect(
      screen.getByText("Steady state reached at t=10"),
    ).toBeInTheDocument();
  });

  it("does not render chatbox on startup page and opens new chat page with input and empty state", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    await renderWithinWorkspace(<ChatPanel visible={true} />);

    // On startup page: no chatbox
    expect(screen.queryByLabelText("Message input")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /start new conversation/i }),
    ).toBeInTheDocument();

    // Click start new conversation
    await userEvent.click(
      screen.getByRole("button", { name: /start new conversation/i }),
    );

    // On new conversation page: centered chatbox and new chat empty state are visible, NOT bottom chatbox
    const centerWrapper = screen.getByTestId("new-chat-center-wrapper");
    expect(centerWrapper).toBeInTheDocument();
    expect(
      within(centerWrapper).getByLabelText("Message input"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Type a message below to begin chatting with the assistant.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /back to conversations/i }),
    ).toBeInTheDocument();

    // Click All Chats to go back
    await userEvent.click(
      screen.getByRole("button", { name: /back to conversations/i }),
    );

    // Back on startup page: no chatbox
    expect(screen.queryByLabelText("Message input")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /start new conversation/i }),
    ).toBeInTheDocument();
  });

  it("renders committed action records in message log and supports reverting and re-applying changes", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    const mockConversations = [
      {
        id: "conv-actions",
        title: "Action History Test",
        messages: [
          { id: "m-user", role: "user" as const, text: "Extend simulation" },
          {
            id: "m-llm",
            role: "llm" as const,
            text: "I updated the simulation time course.",
            committedActions: [
              {
                id: "act-1",
                toolName: "configure_time_course",
                arguments: { endTime: 50 },
                description: "Configure time course simulation to 50s",
                changes: [
                  {
                    field: "End Time",
                    currentValue: "10",
                    proposedValue: "50",
                  },
                ],
                consequences: ["Runs simulation until t=50."],
                status: "committed" as const,
                timestamp: Date.now(),
                revertData: {
                  previousSettings: {
                    startTime: 0,
                    endTime: 10,
                    numberOfPoints: 100,
                  },
                },
                // matches the project stubbed by renderWithinWorkspace
                projectId: "stub",
              },
            ],
          },
        ],
        unixTimestampMs: Date.now() - 1000,
      },
    ];
    localStorage.setItem("chat_history", JSON.stringify(mockConversations));

    await renderWithinWorkspace(<ChatPanel visible={true} />);

    // Open conversation from saved list
    await userEvent.click(screen.getByText("Action History Test"));

    // Verify committed action record details are rendered
    await waitFor(() => {
      expect(screen.getByText("Committed Action")).toBeInTheDocument();
    });
    expect(screen.getByText("configure_time_course")).toBeInTheDocument();
    expect(
      screen.getByText("Configure time course simulation to 50s"),
    ).toBeInTheDocument();
    expect(screen.getByText("End Time")).toBeInTheDocument();
    expect(screen.getByText("50")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /revert change/i }),
    ).toBeInTheDocument();

    // Click Revert Change
    await userEvent.click(
      screen.getByRole("button", { name: /revert change/i }),
    );

    // Verify status changes to Reverted and Re-apply button appears
    await waitFor(() => {
      expect(screen.getByText("Reverted Action")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: /re-apply change/i }),
    ).toBeInTheDocument();

    // Check localStorage was updated with reverted status
    const saved = JSON.parse(
      localStorage.getItem("chat_history") || "[]",
    ) as Array<{
      messages?: Array<{
        committedActions?: Array<{ status: string }>;
      }>;
    }>;
    const savedAction = saved[0]?.messages?.[1]?.committedActions?.[0];
    expect(savedAction?.status).toBe("reverted");

    // Click Re-apply Change
    await userEvent.click(
      screen.getByRole("button", { name: /re-apply change/i }),
    );

    // Verify status returns to Committed
    await waitFor(() => {
      expect(screen.getByText("Committed Action")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: /revert change/i }),
    ).toBeInTheDocument();
  });

  it("should switch the active model from the provider-grouped model popup", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    await renderWithinWorkspace(<ChatPanel visible={true} />);
    const startBtn = screen.queryByRole("button", {
      name: /start new conversation/i,
    });
    if (startBtn) await userEvent.click(startBtn);

    expect(screen.getByLabelText("Message input")).toBeEnabled();

    await userEvent.click(screen.getByRole("button", { name: "Select Model" }));
    await userEvent.click(screen.getByRole("button", { name: /^claude/i }));
    await userEvent.click(
      screen.getByRole("option", { name: /Claude Sonnet 5.5/ }),
    );

    expect(
      screen.getByRole("button", { name: "Select Model" }),
    ).toHaveTextContent("Claude Sonnet 5.5");
    // No Claude key saved, so the input is locked with a prompt to add one
    expect(
      screen.getByText(/please enter a claude api key/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Message input")).toBeDisabled();
  });

  it("should show each provider's own settings when switching providers", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    await renderWithinWorkspace(<ChatPanel visible={true} />);
    await userEvent.click(screen.getByLabelText("Chat Settings"));

    // Opens on the provider of the active model (OpenAI by default)
    const openAiTab = screen.getByRole("tab", { name: /openai/i });
    const claudeTab = screen.getByRole("tab", { name: /claude/i });
    expect(openAiTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("OpenAI API Key")).toBeInTheDocument();
    expect(screen.queryByText("Claude API Key")).not.toBeInTheDocument();

    await userEvent.click(claudeTab);
    expect(claudeTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Claude API Key")).toBeInTheDocument();
    expect(screen.queryByText("OpenAI API Key")).not.toBeInTheDocument();
    expect(
      screen.getByLabelText(/max output tokens per response/i),
    ).toHaveAttribute("placeholder", "Default (8,192)");

    const geminiTab = screen.getByRole("tab", { name: /gemini/i });
    await userEvent.click(geminiTab);
    expect(geminiTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Gemini API Key")).toBeInTheDocument();
    expect(
      screen.getByLabelText(/max output tokens per response/i),
    ).toHaveAttribute("placeholder", "Default (16,384)");
  });

  it("should save separate token limits per provider and reject invalid values", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    await renderWithinWorkspace(<ChatPanel visible={true} />);
    await userEvent.click(screen.getByLabelText("Chat Settings"));

    // OpenAI tab: invalid then valid
    let input = screen.getByLabelText(/max output tokens per response/i);
    await userEvent.type(input, "abc");
    await userEvent.click(
      screen.getByRole("button", { name: /save openai token limit/i }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/whole number/i);
    expect(localStorage.getItem("chat_openAiMaxOutputTokens")).toBeNull();

    await userEvent.clear(input);
    await userEvent.type(input, "32,000");
    await userEvent.click(
      screen.getByRole("button", { name: /save openai token limit/i }),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(localStorage.getItem("chat_openAiMaxOutputTokens")).toBe("32000");

    // Claude tab: its own value, starting empty
    await userEvent.click(screen.getByRole("tab", { name: /claude/i }));
    input = screen.getByLabelText(/max output tokens per response/i);
    expect(input).toHaveValue("");
    await userEvent.type(input, "4000");
    await userEvent.click(
      screen.getByRole("button", { name: /save claude token limit/i }),
    );
    expect(localStorage.getItem("chat_claudeMaxOutputTokens")).toBe("4000");
    expect(localStorage.getItem("chat_openAiMaxOutputTokens")).toBe("32000");

    // Switching back shows the OpenAI value again
    await userEvent.click(screen.getByRole("tab", { name: /openai/i }));
    expect(
      screen.getByLabelText(/max output tokens per response/i),
    ).toHaveValue("32000");
  });

  it("should send the saved token limit with chat requests", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    localStorage.setItem("chat_openAiMaxOutputTokens", JSON.stringify(3000));
    localStorage.setItem("chat_claudeMaxOutputTokens", JSON.stringify(1234));
    const bodies: Array<Record<string, unknown>> = [];
    global.fetch = vi
      .fn()
      .mockImplementation((_url: string, init: { body: string }) => {
        bodies.push(JSON.parse(init.body) as Record<string, unknown>);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ output_text: "Hello!" }),
        });
      });

    await renderWithinWorkspace(<ChatPanel visible={true} />);
    const startBtn = screen.queryByRole("button", {
      name: /start new conversation/i,
    });
    if (startBtn) await userEvent.click(startBtn);

    await userEvent.type(screen.getByLabelText("Message input"), "hi");
    await userEvent.click(screen.getByLabelText("Send message"));

    expect(await screen.findByText("Hello!")).toBeInTheDocument();
    expect(bodies[0].max_output_tokens).toBe(3000);
  });

  it("keeps the reply's status updates as a collapsed step log", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ output_text: "Hello!" }),
    });

    await renderWithinWorkspace(<ChatPanel visible={true} />);
    const startBtn = screen.queryByRole("button", {
      name: /start new conversation/i,
    });
    if (startBtn) await userEvent.click(startBtn);

    await userEvent.type(screen.getByLabelText("Message input"), "hi");
    await userEvent.click(screen.getByLabelText("Send message"));
    expect(await screen.findByText("Hello!")).toBeInTheDocument();

    // The live status line is gone, but the step it showed is kept
    const summary = screen.getByText("1 step taken");
    const step = screen.getByText("Analyzing request...");
    expect(step).not.toBeVisible();
    fireEvent.click(summary);
    expect(step).toBeVisible();

    // ...and saved with the conversation
    const saved = JSON.parse(
      localStorage.getItem("chat_history") || "[]",
    ) as Array<{ messages: Array<{ role: string; statusLog?: string[] }> }>;
    const reply = saved[0].messages.find((m) => m.role === "llm");
    expect(reply?.statusLog).toEqual(["Analyzing request..."]);
  });

  it("should hide revert for actions recorded in a different project", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    localStorage.setItem(
      "chat_history",
      JSON.stringify([
        {
          id: "conv-other-project",
          title: "Other Project Actions",
          messages: [
            { id: "m-user", role: "user", text: "Rewrite the model" },
            {
              id: "m-llm",
              role: "llm",
              text: "Updated the model.",
              committedActions: [
                {
                  id: "act-other",
                  toolName: "update_antimony_model",
                  arguments: { modelCode: "A -> B; k1*A", explanation: "x" },
                  description: "Rewrite model",
                  status: "committed",
                  timestamp: Date.now(),
                  revertData: { previousCode: "other project code" },
                  projectId: "some-other-project",
                },
              ],
            },
          ],
          unixTimestampMs: Date.now() - 1000,
        },
      ]),
    );

    await renderWithinWorkspace(<ChatPanel visible={true} />);
    await userEvent.click(screen.getByText("Other Project Actions"));

    expect(await screen.findByText("Committed Action")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /revert change/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/revert unavailable/i)).toBeInTheDocument();
  });

  it("automatically creates committedAction records with 1-click rollback when confirmation is disabled", async () => {
    localStorage.setItem("chat_apiKey", JSON.stringify("sk-test-key"));
    localStorage.setItem("chat_confirmToolActions", JSON.stringify(false));

    let fetchCount = 0;
    global.fetch = vi.fn().mockImplementation(() => {
      fetchCount++;
      if (fetchCount === 1) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "call_sim_1",
                        type: "function",
                        function: {
                          name: "select_simulator",
                          arguments: JSON.stringify({
                            simulatorName: "COPASI",
                          }),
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
        status: 200,
        json: () =>
          Promise.resolve({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: "I switched the simulator to COPASI.",
                },
              },
            ],
          }),
      });
    });

    await renderWithinWorkspace(<ChatPanel visible={true} />);

    const startBtn = screen.queryByRole("button", {
      name: /start new conversation/i,
    });
    if (startBtn) {
      await userEvent.click(startBtn);
    }

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "Switch simulator to COPASI");
    await userEvent.click(screen.getByLabelText("Send message"));

    // Verify committed action record details are rendered automatically
    await waitFor(() => {
      expect(screen.getByText("Committed Action")).toBeInTheDocument();
    });
    expect(screen.getAllByText("select_simulator").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: /revert change/i }),
    ).toBeInTheDocument();

    // Click Revert Change
    await userEvent.click(
      screen.getByRole("button", { name: /revert change/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("Reverted Action")).toBeInTheDocument();
    });
  });
  it("renders toolbar with copy and more info buttons below LLM messages", async () => {
    await setupChatWithKey();

    const mockResponse = {
      choices: [
        {
          message: {
            role: "assistant",
            content: "Detailed biological response to copy.",
          },
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(mockResponse),
    });

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "Tell me about glycolysis");
    await userEvent.click(screen.getByLabelText("Send message"));

    const matchingTexts = await screen.findAllByText(
      "Detailed biological response to copy.",
    );
    expect(matchingTexts.length).toBeGreaterThanOrEqual(1);

    // Toolbar buttons
    const copyBtn = screen.getByRole("button", { name: /copy message text/i });
    const infoBtn = screen.getByRole("button", { name: /more information/i });

    expect(copyBtn).toBeInTheDocument();
    expect(infoBtn).toBeInTheDocument();

    // Click copy button
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextMock,
      },
    });

    await userEvent.click(copyBtn);
    expect(writeTextMock).toHaveBeenCalledWith(
      "Detailed biological response to copy.",
    );
    expect(screen.getByText("Copied")).toBeInTheDocument();

    // Click More info button to toggle details
    await userEvent.click(infoBtn);
    expect(screen.getByText("Debug & Execution Details")).toBeInTheDocument();
  });

  it("displays response info popup with token usage, date sent, model used, and debug info dropdown", async () => {
    await setupChatWithKey();

    const mockResponse = {
      choices: [
        {
          message: {
            role: "assistant",
            content: "Response with detailed token metrics.",
          },
        },
      ],
      usage: {
        prompt_tokens: 142,
        completion_tokens: 68,
        total_tokens: 210,
        prompt_tokens_details: {
          cached_tokens: 32,
        },
      },
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(mockResponse),
    });

    const input = screen.getByLabelText("Message input");
    await userEvent.type(input, "Analyze reaction kinetics");
    await userEvent.click(screen.getByLabelText("Send message"));

    const matchingTexts = await screen.findAllByText(
      "Response with detailed token metrics.",
    );
    expect(matchingTexts.length).toBeGreaterThanOrEqual(1);

    const infoBtn = screen.getByRole("button", { name: /more information/i });
    await userEvent.click(infoBtn);

    // Dialog title
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Message Information")).toBeInTheDocument();

    // Model used
    expect(within(dialog).getByText("Model Used")).toBeInTheDocument();
    expect(within(dialog).getByText("GPT-6.1 Terra ($$)")).toBeInTheDocument();
    expect(within(dialog).getByText("OpenAI")).toBeInTheDocument();

    // Date sent
    expect(within(dialog).getByText("Date Sent")).toBeInTheDocument();

    // Token usage info
    expect(within(dialog).getByText("Token Usage")).toBeInTheDocument();
    expect(within(dialog).getByText("142")).toBeInTheDocument();
    expect(within(dialog).getByText("Prompt Tokens")).toBeInTheDocument();
    expect(within(dialog).getByText("68")).toBeInTheDocument();
    expect(within(dialog).getByText("Completion Tokens")).toBeInTheDocument();
    expect(within(dialog).getByText("210")).toBeInTheDocument();
    expect(within(dialog).getByText("Total Tokens")).toBeInTheDocument();
    expect(within(dialog).getByText("32")).toBeInTheDocument();
    expect(within(dialog).getByText("Cached Tokens")).toBeInTheDocument();

    // Optional expandable debug dropdown
    expect(
      within(dialog).getByText("Debug & Execution Details"),
    ).toBeInTheDocument();

    // Close button dismisses popup
    const closeBtn = within(dialog).getByRole("button", {
      name: /close message information dialog/i,
    });
    await userEvent.click(closeBtn);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("stores imported conversations without revert data or project ids", async () => {
    await renderWithinWorkspace(<ChatPanel visible={true} />);

    const imported = {
      id: "imported-1",
      title: "Imported With Revert Data",
      unixTimestampMs: Date.now() - 1000,
      messages: [
        { id: "1", role: "user", text: "Set end time to 50" },
        {
          id: "2",
          role: "llm",
          text: "Done.",
          committedActions: [
            {
              id: "action-1",
              toolName: "configure_time_course",
              arguments: { endTime: 50 },
              description: "Configure time course simulation to 50s",
              status: "committed",
              timestamp: Date.now(),
              revertData: {
                previousSettings: {
                  startTime: 0,
                  endTime: 10,
                  numberOfPoints: 100,
                },
              },
              // matches the project stubbed by renderWithinWorkspace
              projectId: "stub",
            },
          ],
        },
      ],
    };
    const file = new File([JSON.stringify(imported)], "conversation.json", {
      type: "application/json",
    });

    await userEvent.upload(
      screen.getByLabelText("Import conversation file"),
      file,
    );

    await waitFor(() => {
      const saved = JSON.parse(
        localStorage.getItem("chat_history") || "[]",
      ) as Array<{ title?: string }>;
      expect(saved.some((c) => c.title === imported.title)).toBe(true);
    });

    const saved = JSON.parse(
      localStorage.getItem("chat_history") || "[]",
    ) as Array<{
      title?: string;
      messages?: Array<{ committedActions?: Array<Record<string, unknown>> }>;
    }>;
    const action = saved.find((c) => c.title === imported.title)?.messages?.[1]
      ?.committedActions?.[0];
    expect(action?.toolName).toBe("configure_time_course");
    expect(action).not.toHaveProperty("revertData");
    expect(action).not.toHaveProperty("projectId");
  });
});
