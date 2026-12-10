import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import {
  BRIDGE_INSTALL_COMMAND,
  BRIDGE_SETUP_PROMPT,
  ClaudeCodeBridgeSettings,
} from "../chat/ClaudeCodeBridgeSettings";

const renderSettings = () =>
  render(
    <Provider>
      <ClaudeCodeBridgeSettings />
    </Provider>,
  );

describe("ClaudeCodeBridgeSettings", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the installation guide collapsed until opened", () => {
    renderSettings();
    const prompt = screen.getByText(BRIDGE_SETUP_PROMPT);
    const command = screen.getByText(BRIDGE_INSTALL_COMMAND);
    expect(prompt).not.toBeVisible();
    expect(command).not.toBeVisible();

    fireEvent.click(screen.getByText("Installation guide"));
    expect(prompt).toBeVisible();
    expect(command).toBeVisible();
  });

  it("copies the install command", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderSettings();

    fireEvent.click(
      screen.getByRole("button", { name: "Copy install command" }),
    );
    expect(writeText).toHaveBeenCalledWith(BRIDGE_INSTALL_COMMAND);
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
  });

  it("copies the setup prompt for Claude Code", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderSettings();

    expect(BRIDGE_SETUP_PROMPT).toContain(
      "https://sys-bio.github.io/WebIridium/claude-code-setup.md",
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy setup prompt" }));
    expect(writeText).toHaveBeenCalledWith(BRIDGE_SETUP_PROMPT);
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
  });
});
