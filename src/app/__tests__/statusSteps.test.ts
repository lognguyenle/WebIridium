import { describe, expect, it } from "vitest";
import { appendStatusStep, MAX_STATUS_STEPS } from "../chat/statusSteps";

describe("appendStatusStep", () => {
  it("adds new steps and skips an immediate repeat", () => {
    let log = appendStatusStep(undefined, "Analyzing request...");
    log = appendStatusStep(log, "Analyzing request...");
    log = appendStatusStep(log, "Running the simulation...");
    expect(log).toEqual(["Analyzing request...", "Running the simulation..."]);
  });

  it("ignores empty steps", () => {
    expect(appendStatusStep(["a"], "")).toEqual(["a"]);
  });

  it("keeps only the newest steps", () => {
    let log: string[] = [];
    for (let i = 0; i < MAX_STATUS_STEPS + 5; i++) {
      log = appendStatusStep(log, `step ${i}`);
    }
    expect(log).toHaveLength(MAX_STATUS_STEPS);
    expect(log[0]).toBe("step 5");
  });
});
