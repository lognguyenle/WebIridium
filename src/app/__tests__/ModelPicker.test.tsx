import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ModelPicker from "../chat/ModelPicker";
import { AVAILABLE_MODELS } from "@/globals/chat";
import { TooltipProvider } from "@/components/Tooltip";

const openAiCount = AVAILABLE_MODELS.filter(
  (m) => m.provider === "openai",
).length;
const claudeCount = AVAILABLE_MODELS.filter(
  (m) => m.provider === "anthropic",
).length;

const renderPicker = (
  overrides: Partial<React.ComponentProps<typeof ModelPicker>> = {},
) => {
  const onChange = vi.fn();
  render(
    <TooltipProvider>
      <ModelPicker
        model="gpt-6.1-terra"
        onChange={onChange}
        hasKey={{ openai: true, anthropic: false, google: false }}
        {...overrides}
      />
    </TooltipProvider>,
  );
  return { onChange };
};

describe("ModelPicker", () => {
  it("should show the active model name and cost on the trigger", () => {
    renderPicker();
    const trigger = screen.getByRole("button", { name: "Select Model" });
    expect(trigger).toHaveTextContent("GPT-6.1 Terra");
    expect(trigger).toHaveTextContent("$");
  });

  it("should list providers with the active provider's models expanded", async () => {
    renderPicker();
    await userEvent.click(screen.getByRole("button", { name: "Select Model" }));

    const openAiGroup = screen.getByRole("button", { name: /^openai/i });
    const claudeGroup = screen.getByRole("button", { name: /^claude/i });
    expect(openAiGroup).toHaveAttribute("aria-expanded", "true");
    expect(claudeGroup).toHaveAttribute("aria-expanded", "false");

    const openAiList = screen.getByRole("listbox", { name: "OpenAI models" });
    expect(within(openAiList).getAllByRole("option")).toHaveLength(openAiCount);
    expect(
      within(openAiList).getByRole("option", { name: /GPT-6.1 Terra/ }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      screen.queryByRole("listbox", { name: "Claude models" }),
    ).not.toBeInTheDocument();

    // Provider without a key is flagged
    expect(within(claudeGroup).getByText("No API key")).toBeInTheDocument();
    expect(
      within(openAiGroup).queryByText("No API key"),
    ).not.toBeInTheDocument();
  });

  it("should expand a provider and select one of its models", async () => {
    const { onChange } = renderPicker();
    await userEvent.click(screen.getByRole("button", { name: "Select Model" }));
    await userEvent.click(screen.getByRole("button", { name: /^claude/i }));

    const claudeList = screen.getByRole("listbox", { name: "Claude models" });
    expect(within(claudeList).getAllByRole("option")).toHaveLength(claudeCount);

    await userEvent.click(
      within(claudeList).getByRole("option", { name: /Claude Opus 5.5/ }),
    );
    expect(onChange).toHaveBeenCalledWith("claude-opus-5-5");
    // Popup closes after picking
    expect(
      screen.queryByRole("listbox", { name: "Claude models" }),
    ).not.toBeInTheDocument();
  });

  it("should collapse an expanded provider", async () => {
    renderPicker();
    await userEvent.click(screen.getByRole("button", { name: "Select Model" }));
    await userEvent.click(screen.getByRole("button", { name: /^openai/i }));
    expect(
      screen.queryByRole("listbox", { name: "OpenAI models" }),
    ).not.toBeInTheDocument();
  });

  it("should open on the Claude group when a Claude model is active", async () => {
    renderPicker({ model: "claude-sonnet-5-5" });
    await userEvent.click(screen.getByRole("button", { name: "Select Model" }));
    expect(
      screen.getByRole("listbox", { name: "Claude models" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("listbox", { name: "OpenAI models" }),
    ).not.toBeInTheDocument();
  });

  it("should be disabled while a reply is pending", () => {
    renderPicker({ disabled: true });
    expect(screen.getByRole("button", { name: "Select Model" })).toBeDisabled();
  });
});
