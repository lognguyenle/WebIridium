import { describe, it, expect, beforeEach, vi } from "vitest";
import { createStore, type Atom, type WritableAtom } from "jotai";
import { readSimulationResultsTool } from "../chat/harness/tools/resultTools";
import { setSlidersTool } from "../chat/harness/tools/sliderTools";
import { simulationTools } from "../chat/harness/tools/simulationTools";
import { type ToolContext } from "../chat/harness/types";
import { activeProjectFileAtom } from "@/globals/project";
import type { ProjectId } from "@/features/savedData";
import { variablesAtom } from "@/globals/model";
import { parameterScanOptionsAtom } from "@/globals/settings";
import { currentBottomPanelAtom } from "@/globals/layout";
import { variableSliderStatesAtom } from "@/globals/slider";
import {
  simulationResultAtom,
  simulateTimeCourseAtom,
  computeSteadyStateAtom,
  runParameterScanAtom,
} from "@/globals/simulation";
import type {
  SimulationResult,
  Variable,
} from "@/features/simulation/Simulator";

type Data = Record<string, any>;

const timeCourse = (points: number, species = ["[S1]", "[S2]"]) =>
  ({
    type: "timeCourse",
    columns: [
      {
        title: "time",
        values: Array.from({ length: points }, (_, i) => i * 0.1),
      },
      ...species.map((title, s) => ({
        title,
        values: Array.from({ length: points }, (_, i) => i * (s + 1)),
      })),
    ],
  }) as SimulationResult;

const emptyMatrix = { columns: [], rows: [], values: [] };

const steadyState = {
  type: "steadyState",
  value: 1e-9,
  concentrations: [
    { name: "S1", value: 1.23456789 },
    { name: "S2", value: 2 },
  ],
  eigenValues: [
    [-1, 0],
    [-2, 0.5],
  ],
  jacobian: {
    columns: ["S1", "S2"],
    rows: ["S1", "S2"],
    values: [
      [-1, 0],
      [1, -2],
    ],
  },
  concentrationControl: emptyMatrix,
  fluxControl: emptyMatrix,
  elasticities: emptyMatrix,
} as SimulationResult;

const settable = (name: string, defaultValue: number): Variable => ({
  type: "settable",
  name,
  setName: name,
  defaultValue,
  defaultDisplayName: name,
  category: "Parameters",
});

describe("Result and slider tools", () => {
  let store: ReturnType<typeof createStore>;
  let context: ToolContext;
  let variables: Variable[];
  let simulate: ReturnType<typeof vi.fn>;
  let steady: ReturnType<typeof vi.fn>;
  let scan: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    store = createStore();
    store.set(activeProjectFileAtom, "project-1" as unknown as ProjectId);
    variables = [
      settable("k1", 0.5),
      settable("k2", 2),
      { ...settable("S1", 10), category: "Floating Species" },
      {
        type: "normal",
        name: "J0",
        defaultDisplayName: "J0",
        category: "Reactions",
      } as Variable,
    ];
    simulate = vi.fn().mockResolvedValue({ type: "success" });
    steady = vi.fn().mockResolvedValue({ type: "success" });
    scan = vi.fn().mockResolvedValue({ type: "success" });

    const mocked = new Map<unknown, ReturnType<typeof vi.fn>>([
      [simulateTimeCourseAtom, simulate],
      [computeSteadyStateAtom, steady],
      [runParameterScanAtom, scan],
    ]);

    context = {
      get: <Value>(atom: Atom<Value>): Value =>
        atom === (variablesAtom as unknown as Atom<Value>)
          ? (variables as Value)
          : store.get(atom),
      set: <Value, Args extends unknown[], Result>(
        atom: WritableAtom<Value, Args, Result>,
        ...args: Args
      ): Result => {
        const mock = mocked.get(atom);
        if (mock) return mock(...args) as Result;
        return store.set(atom, ...args);
      },
    };
  });

  it("registers both tools with the harness", () => {
    const names = simulationTools.map((t) => t.name);
    expect(names).toContain("read_simulation_results");
    expect(names).toContain("set_sliders");
    expect(readSimulationResultsTool.mutatesState).toBe(false);
    expect(setSlidersTool.mutatesState).toBe(true);
  });

  describe("read_simulation_results", () => {
    const read = (args: Data) =>
      readSimulationResultsTool.execute(args, context) as {
        success: boolean;
        message: string;
        error?: string;
        data?: Data & { rows: (number | string)[][] };
      };

    it("fails when there are no results", () => {
      const res = read({});
      expect(res.success).toBe(false);
      expect(res.error).toBe("NO_RESULTS");
    });

    it("pages through a time course", () => {
      store.set(simulationResultAtom, timeCourse(120));

      const first = read({});
      expect(first.success).toBe(true);
      expect(first.data?.columns).toEqual(["time", "[S1]", "[S2]"]);
      expect(first.data?.rows).toHaveLength(50);
      expect(first.data?.totalRows).toBe(120);
      expect(first.data?.nextOffset).toBe(50);

      const last = read({ offset: 100, limit: 50 });
      expect(last.data?.rows).toHaveLength(20);
      expect(last.data?.rows[0]).toEqual([10, 100, 200]);
      expect(last.data?.nextOffset).toBeNull();
      expect(last.message).toContain("last page");
    });

    it("filters variables, keeps time, and matches without brackets", () => {
      store.set(simulationResultAtom, timeCourse(5));
      const res = read({ variables: ["s2"], limit: 2 });
      expect(res.data?.columns).toEqual(["time", "[S2]"]);
      expect(res.data?.rows).toEqual([
        [0, 0],
        [0.1, 2],
      ]);
    });

    it("rejects unknown variables before running", () => {
      store.set(simulationResultAtom, timeCourse(5));
      const invalid = readSimulationResultsTool.validate!(
        { variables: ["Nope"] },
        context,
      );
      expect(invalid?.error).toBe("UNKNOWN_VARIABLE");
      expect(invalid?.message).toContain("[S1]");
    });

    it("samples with a stride", () => {
      store.set(simulationResultAtom, timeCourse(100));
      const res = read({ stride: 30, variables: ["S1"] });
      expect(res.data?.rows.map((r) => r[1])).toEqual([0, 30, 60, 90]);
      expect(res.data?.nextOffset).toBeNull();
    });

    it("lowers the limit to keep a page under the cell cap", () => {
      const species = Array.from({ length: 99 }, (_, i) => `[X${i}]`);
      store.set(simulationResultAtom, timeCourse(200, species));
      const res = read({ limit: 200 });
      // 100 columns * 40 rows = 4000 cells
      expect(res.data?.rows).toHaveLength(40);
      expect(res.data?.note).toContain("limit lowered");
    });

    it("rejects negative offsets and zero limits", () => {
      store.set(simulationResultAtom, timeCourse(5));
      expect(
        readSimulationResultsTool.validate!({ offset: -1 }, context)?.error,
      ).toBe("INVALID_OFFSET");
      expect(
        readSimulationResultsTool.validate!({ limit: 0 }, context)?.error,
      ).toBe("INVALID_LIMIT");
    });

    it("reads steady state concentrations, filtered by species", () => {
      store.set(simulationResultAtom, steadyState);
      const res = read({ variables: ["S1"] });
      expect(res.data?.columns).toEqual(["species", "value"]);
      expect(res.data?.rows).toEqual([["S1", 1.23457]]);
    });

    it("reads a steady state matrix section", () => {
      store.set(simulationResultAtom, steadyState);
      const res = read({ section: "jacobian" });
      expect(res.data?.columns).toEqual(["row", "S1", "S2"]);
      expect(res.data?.rows).toEqual([
        ["S1", -1, 0],
        ["S2", 1, -2],
      ]);
      expect(
        readSimulationResultsTool.validate!({ section: "bogus" }, context)
          ?.error,
      ).toBe("INVALID_SECTION");
    });

    it("reads one run of a time course parameter scan", () => {
      const base = timeCourse(3) as { columns: unknown };
      store.set(simulationResultAtom, {
        type: "parameterScan",
        mode: "timeCourse",
        parameter: "k1",
        scans: [
          { ...base, type: "timeCourse", parameterValue: 1, scanPercent: 0 },
          { ...base, type: "timeCourse", parameterValue: 2, scanPercent: 1 },
        ],
      } as SimulationResult);

      const res = read({ scanIndex: 1 });
      expect(res.success).toBe(true);
      expect(res.data?.scanIndex).toBe(1);
      expect(res.data?.scanValues).toEqual([1, 2]);
      expect(res.data?.description).toContain("k1 = 2");

      const bad = readSimulationResultsTool.validate!(
        { scanIndex: 5 },
        context,
      );
      expect(bad?.error).toBe("INVALID_SCAN_INDEX");
    });

    it("reads a steady state parameter scan as one row per value", () => {
      store.set(simulationResultAtom, {
        type: "parameterScan",
        mode: "steadyState",
        parameter: "k1",
        scans: [
          {
            parameterValue: 1,
            scanPercent: 0,
            concentrations: [{ name: "S1", value: 3 }],
          },
          {
            parameterValue: 2,
            scanPercent: 1,
            concentrations: [{ name: "S1", value: 4 }],
          },
        ],
      } as SimulationResult);
      const res = read({});
      expect(res.data?.columns).toEqual(["k1", "S1"]);
      expect(res.data?.rows).toEqual([
        [1, 3],
        [2, 4],
      ]);
    });
  });

  describe("set_sliders", () => {
    const run = async (args: Data) =>
      (await setSlidersTool.execute(args, context)) as {
        success: boolean;
        message: string;
        error?: string;
        data?: Data;
      };

    it("rejects variables that cannot have a slider", () => {
      const invalid = setSlidersTool.validate!(
        { sliders: [{ variable: "J0", value: 1 }] },
        context,
      );
      expect(invalid?.error).toBe("UNKNOWN_VARIABLE");
      expect(invalid?.message).toContain("k1");
    });

    it("turns on a slider and opens the panel without running a simulation", async () => {
      const res = await run({ sliders: [{ variable: "k1", value: 1 }] });
      expect(res.success).toBe(true);
      expect(store.get(variableSliderStatesAtom).k1).toEqual({
        value: 1,
        min: 0.05,
        max: 2.5,
      });
      expect(store.get(currentBottomPanelAtom)).toBe("Sliders");
      expect(simulate).not.toHaveBeenCalled();
      expect(steady).not.toHaveBeenCalled();
      expect(scan).not.toHaveBeenCalled();
      expect(res.message).toContain("call run_simulation");
    });

    it("widens an implicit bound but rejects a value outside an explicit one", async () => {
      await run({ sliders: [{ variable: "k2", value: 50 }] });
      expect(store.get(variableSliderStatesAtom).k2.max).toBe(50);

      const invalid = setSlidersTool.validate!(
        { sliders: [{ variable: "k1", value: 5, max: 2 }] },
        context,
      );
      expect(invalid?.error).toBe("VALUE_OUT_OF_RANGE");
    });

    it("accepts case-insensitive names and numeric strings", async () => {
      await run({ sliders: [{ variable: "K1", value: "0.75" }] });
      expect(store.get(variableSliderStatesAtom).k1.value).toBe(0.75);
    });

    it("turns a slider off", async () => {
      store.set(variableSliderStatesAtom, {
        k1: { value: 1, min: 0, max: 2 },
      });
      await run({ sliders: [{ variable: "k1", enabled: false }] });
      expect(store.get(variableSliderStatesAtom)).toEqual({});
    });

    it("locks the scanned parameter while a scan result is shown", () => {
      store.set(parameterScanOptionsAtom, {
        ...store.get(parameterScanOptionsAtom),
        varyingParameter: "k1",
      });
      store.set(simulationResultAtom, {
        type: "parameterScan",
        mode: "steadyState",
        parameter: "k1",
        scans: [],
      } as SimulationResult);
      const invalid = setSlidersTool.validate!(
        { sliders: [{ variable: "k1", value: 1 }] },
        context,
      );
      expect(invalid?.error).toBe("SLIDER_LOCKED");
    });

    it("describes changes, including opening the panel", () => {
      const details = setSlidersTool.describeChanges!(
        { sliders: [{ variable: "k1", value: 1 }] },
        context,
      );
      expect(details.changes).toEqual([
        {
          field: "Slider: k1",
          currentValue: "Off (model value)",
          proposedValue: "1 (range 0.05 to 2.5)",
        },
        {
          field: "Sliders panel",
          currentValue: "Closed (sliders not applied)",
          proposedValue: "Open (sliders applied)",
        },
      ]);
    });

    it("reverts to the previous sliders and panel", async () => {
      store.set(variableSliderStatesAtom, {
        k2: { value: 3, min: 0, max: 10 },
      });
      store.set(simulationResultAtom, timeCourse(3));
      const args = { sliders: [{ variable: "k1", value: 1 }] };
      const revertData = setSlidersTool.getRevertData!(args, context);
      await run(args);

      const res = await setSlidersTool.revert!(revertData, context);
      expect(res.success).toBe(true);
      expect(store.get(variableSliderStatesAtom)).toEqual({
        k2: { value: 3, min: 0, max: 10 },
      });
      expect(store.get(currentBottomPanelAtom)).toBeNull();
      expect(simulate).not.toHaveBeenCalled();
    });
  });
});
