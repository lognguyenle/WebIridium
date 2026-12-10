import { describe, expect, it } from "vitest";
import {
  TOOL_PROGRESS_LABELS,
  toolProgressLabel,
} from "@/features/chat/harness/tools/toolLabels";
import { simulationTools } from "@/features/chat/harness/tools/simulationTools";

describe("toolProgressLabel", () => {
  it("should use the plain-language label for known tools", () => {
    expect(toolProgressLabel("run_simulation")).toBe("Running the simulation");
    expect(toolProgressLabel("update_antimony_model")).toBe(
      "Editing the model",
    );
  });

  it("should fall back to a readable name for unknown tools", () => {
    expect(toolProgressLabel("export_sbml_file")).toBe(
      "Using export sbml file",
    );
    expect(toolProgressLabel("")).toBe("Using a tool");
  });

  it("should have a label for every built-in tool", () => {
    for (const tool of simulationTools) {
      expect(TOOL_PROGRESS_LABELS[tool.name], tool.name).toBeDefined();
    }
  });
});
