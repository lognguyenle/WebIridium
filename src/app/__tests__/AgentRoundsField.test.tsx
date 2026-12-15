import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AgentRoundsField } from "../chat/AgentRoundsField";
import { DEFAULT_AGENT_ROUNDS, parseAgentRounds } from "@/globals/chat";
import { TooltipProvider } from "@/components/Tooltip";

const renderField = (
  value: number | null,
  onChange: (v: number | null) => void,
) =>
  render(
    <TooltipProvider>
      <AgentRoundsField value={value} onChange={onChange} />
    </TooltipProvider>,
  );

describe("parseAgentRounds", () => {
  it("accepts whole numbers in range", () => {
    expect(parseAgentRounds(" 25 ")).toEqual({ value: 25 });
  });

  it("rejects values out of range or not whole", () => {
    expect(parseAgentRounds("0")).toHaveProperty("error");
    expect(parseAgentRounds("51")).toHaveProperty("error");
    expect(parseAgentRounds("2.5")).toHaveProperty("error");
    expect(parseAgentRounds("")).toHaveProperty("error");
  });
});

describe("AgentRoundsField", () => {
  it("defaults to 10 rounds", () => {
    expect(DEFAULT_AGENT_ROUNDS).toBe(10);
  });

  it("saves a valid value", () => {
    const onChange = vi.fn();
    renderField(10, onChange);
    fireEvent.change(screen.getByLabelText("Max Rounds per Reply"), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save max rounds" }));
    expect(onChange).toHaveBeenCalledWith(20);
  });

  it("shows an error and does not save an invalid value", () => {
    const onChange = vi.fn();
    renderField(10, onChange);
    fireEvent.change(screen.getByLabelText("Max Rounds per Reply"), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save max rounds" }));
    expect(screen.getByRole("alert")).toHaveTextContent("between 1 and 50");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("resets to the default", () => {
    const onChange = vi.fn();
    renderField(30, onChange);
    fireEvent.click(
      screen.getByRole("button", { name: "Reset max rounds to default" }),
    );
    expect(onChange).toHaveBeenCalledWith(DEFAULT_AGENT_ROUNDS);
  });

  it("turns on no limit", () => {
    const onChange = vi.fn();
    renderField(10, onChange);
    fireEvent.click(screen.getByRole("checkbox", { name: /No limit/ }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("disables the number while there is no limit, and turns it back off", () => {
    const onChange = vi.fn();
    renderField(null, onChange);
    expect(screen.getByLabelText("Max Rounds per Reply")).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /No limit/ }));
    expect(onChange).toHaveBeenCalledWith(10);
  });
});
