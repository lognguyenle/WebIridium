import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import {
  BRIDGE_INSTALL_COMMAND,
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

  it("explains what the connection does", () => {
    renderSettings();
    expect(
      screen.getByText(/work with the project open in this tab/),
    ).toBeInTheDocument();
  });

  it("keeps the installation guide collapsed until opened", () => {
    renderSettings();
    const command = screen.getByText(BRIDGE_INSTALL_COMMAND);
    expect(command).not.toBeVisible();

    fireEvent.click(screen.getByText("Installation guide"));
    expect(command).toBeVisible();
  });

  it("copies the install command", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderSettings();

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(BRIDGE_INSTALL_COMMAND);
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
  });
});
