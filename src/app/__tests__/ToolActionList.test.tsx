import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToolActionList } from "../chat/ToolActionCard";
import type { ExecutedToolRecord } from "@/features/chat/harness";

const tool = (
  id: string,
  name: string,
  success: boolean,
  turn = 1,
): ExecutedToolRecord => ({
  id,
  name,
  arguments: { endTime: 50 },
  result: { success, message: `${name} ${success ? "done" : "failed"}` },
  turn,
  step: Number(id),
});

describe("ToolActionList", () => {
  it("is collapsed until the summary is clicked", () => {
    render(
      <ToolActionList
        tools={[
          tool("1", "configure_time_course", true),
          tool("2", "run_simulation", false, 2),
        ]}
      />,
    );

    const summary = screen.getByText(
      "2 actions executed across 2 rounds · 1 failed",
    );
    const card = screen.getByText("run_simulation failed");
    expect(card).not.toBeVisible();

    fireEvent.click(summary);
    expect(card).toBeVisible();
  });

  it("uses the singular for one action", () => {
    render(<ToolActionList tools={[tool("1", "run_simulation", true)]} />);
    expect(screen.getByText("1 action executed")).toBeInTheDocument();
  });
});
