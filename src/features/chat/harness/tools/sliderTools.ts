/**
 * Slider control for the WebIridium Agent Harness.
 *
 * Sliders override settable variables (parameters, species initial values)
 * for simulation without editing the model code. They only take effect while
 * the Sliders panel is open, so this tool opens it.
 */

import {
  type AgentTool,
  type ChangeReviewDetails,
  type StateChangeItem,
  type ToolContext,
  type ToolExecutionResult,
} from "../types";
import { type ToolArgs, toFiniteNumber, noActiveProjectResult } from "./shared";
import { hasActiveProjectAtom } from "@/globals/project";
import { variablesAtom } from "@/globals/model";
import { parameterScanOptionsAtom } from "@/globals/settings";
import { currentBottomPanelAtom, type BottomPanel } from "@/globals/layout";
import {
  getInitialSliderState,
  variableSliderStatesAtom,
  type VariableSliderState,
} from "@/globals/slider";
import { simulationResultAtom } from "@/globals/simulation";
import type { SettableVariable } from "@/features/simulation/Simulator";

type SliderStates = Record<string, VariableSliderState>;
/** Maps a variable name to its new slider state, or null to deactivate it. */
type SliderUpdates = Record<string, VariableSliderState | null>;

const MAX_LISTED_NAMES = 40;

const formatState = (state: VariableSliderState | null | undefined) =>
  state
    ? `${state.value} (range ${state.min} to ${state.max})`
    : "Off (model value)";

const getSettableVariables = (context: ToolContext): SettableVariable[] =>
  (context.get(variablesAtom) ?? []).filter(
    (v): v is SettableVariable => v.type === "settable",
  );

const listNames = (vars: SettableVariable[]) => {
  const names = vars.map((v) => v.name);
  return names.length > MAX_LISTED_NAMES
    ? `${names.slice(0, MAX_LISTED_NAMES).join(", ")}, ... (${names.length} total)`
    : names.join(", ");
};

const fail = (message: string, error: string): ToolExecutionResult => ({
  success: false,
  message,
  error,
});

/**
 * Works out the slider states the call will produce, or the first problem.
 * Shared by validate, describeChanges and execute so they always agree.
 */
const resolveSliderUpdates = (
  args: ToolArgs,
  context: ToolContext,
): { updates: SliderUpdates } | { error: ToolExecutionResult } => {
  if (!context.get(hasActiveProjectAtom)) {
    return { error: noActiveProjectResult() };
  }
  const entries: unknown[] = Array.isArray(args.sliders) ? args.sliders : [];
  if (entries.length === 0) {
    return {
      error: fail(
        "Provide at least one slider in `sliders`.",
        "NO_SLIDERS_GIVEN",
      ),
    };
  }

  const settable = getSettableVariables(context);
  const current = context.get(variableSliderStatesAtom);
  const scan = context.get(parameterScanOptionsAtom);
  const scanning = context.get(simulationResultAtom)?.type === "parameterScan";
  const updates: SliderUpdates = {};

  for (const raw of entries) {
    const entry = (raw && typeof raw === "object" ? raw : {}) as ToolArgs;
    const requested =
      typeof entry.variable === "string" ? entry.variable.trim() : "";
    const variable =
      settable.find((v) => v.name === requested) ??
      settable.find((v) => v.name.toLowerCase() === requested.toLowerCase());
    if (!variable) {
      return {
        error: fail(
          `'${requested || String(entry.variable)}' is not a variable that can have a slider. Settable variables: ${listNames(settable)}.`,
          "UNKNOWN_VARIABLE",
        ),
      };
    }
    const name = variable.name;
    if (name in updates) {
      return {
        error: fail(
          `'${name}' is listed more than once.`,
          "DUPLICATE_VARIABLE",
        ),
      };
    }
    if (scanning && scan.varyingParameter === name) {
      return {
        error: fail(
          `'${name}' is the parameter being scanned, so its slider is locked. Change the parameter scan instead.`,
          "SLIDER_LOCKED",
        ),
      };
    }

    const value = toFiniteNumber(entry.value);
    const min = toFiniteNumber(entry.min);
    const max = toFiniteNumber(entry.max);
    for (const key of ["value", "min", "max"] as const) {
      if (
        entry[key] !== undefined &&
        toFiniteNumber(entry[key]) === undefined
      ) {
        return {
          error: fail(
            `${key} for '${name}' must be a finite number (got ${JSON.stringify(entry[key])}).`,
            "INVALID_NUMBER",
          ),
        };
      }
    }

    if (entry.enabled === false) {
      if (value !== undefined || min !== undefined || max !== undefined) {
        return {
          error: fail(
            `'${name}' sets enabled=false together with value/min/max. Either turn the slider off or set its values.`,
            "CONFLICTING_SLIDER_ARGS",
          ),
        };
      }
      updates[name] = null;
      continue;
    }

    const base = current[name] ?? getInitialSliderState(variable);
    const next: VariableSliderState = {
      value: value ?? base.value,
      min: min ?? base.min,
      max: max ?? base.max,
    };
    // Widen an implicit bound so the value fits; an explicit bound is a
    // request, so a value outside it is an error.
    if (next.value < next.min) {
      if (min !== undefined) {
        return {
          error: fail(
            `value ${next.value} for '${name}' is below the requested min ${next.min}.`,
            "VALUE_OUT_OF_RANGE",
          ),
        };
      }
      next.min = next.value;
    }
    if (next.value > next.max) {
      if (max !== undefined) {
        return {
          error: fail(
            `value ${next.value} for '${name}' is above the requested max ${next.max}.`,
            "VALUE_OUT_OF_RANGE",
          ),
        };
      }
      next.max = next.value;
    }
    if (next.min >= next.max) {
      return {
        error: fail(
          `min (${next.min}) must be less than max (${next.max}) for '${name}'.`,
          "INVALID_RANGE",
        ),
      };
    }
    updates[name] = next;
  }
  return { updates };
};

const applyUpdates = (current: SliderStates, updates: SliderUpdates) => {
  const next: SliderStates = { ...current };
  for (const [name, state] of Object.entries(updates)) {
    if (state) next[name] = state;
    else delete next[name];
  }
  return next;
};

const validateSetSliders = (
  args: ToolArgs,
  context: ToolContext,
): ToolExecutionResult | null => {
  const resolved = resolveSliderUpdates(args, context);
  return "error" in resolved ? resolved.error : null;
};

export const setSlidersTool: AgentTool = {
  name: "set_sliders",
  description:
    "Turns sliders on or off and sets their value and range. A slider temporarily overrides a parameter or species initial value for simulation without editing the model code, which makes it the quickest way to try 'what if k1 were 0.5?'. " +
    "Sliders only apply while the Sliders panel is open, so this tool opens it. It does NOT run a simulation: call run_simulation afterwards (in the same reply) to see the effect. " +
    "A newly enabled slider starts from the model value with a range of 0.1x to 5x; a value outside the range widens the range unless you set min/max yourself. " +
    "To make values permanent, use update_antimony_model instead. Always requires user commitment before applying.",
  mutatesState: true,
  parameters: {
    type: "object",
    properties: {
      sliders: {
        type: "array",
        description: "One entry per slider to change.",
        items: {
          type: "object",
          properties: {
            variable: {
              type: "string",
              description:
                "Name of the parameter or species, as in the model (e.g. 'k1', 'S1').",
            },
            value: {
              type: "number",
              description: "New slider value.",
            },
            min: {
              type: "number",
              description: "New lower bound of the slider range.",
            },
            max: {
              type: "number",
              description: "New upper bound of the slider range.",
            },
            enabled: {
              type: "boolean",
              description:
                "false turns the slider off so the model value is used again. Defaults to true.",
            },
          },
          required: ["variable"],
        },
      },
    },
    required: ["sliders"],
  },
  validate: validateSetSliders,
  describeAction: (args) => {
    const names = (Array.isArray(args.sliders) ? args.sliders : [])
      .map((s: ToolArgs) => (typeof s?.variable === "string" ? s.variable : ""))
      .filter(Boolean)
      .join(", ");
    return `Set sliders: ${names || "(none)"}`;
  },
  describeChanges: (args, context): ChangeReviewDetails => {
    const resolved = resolveSliderUpdates(args, context);
    if ("error" in resolved) {
      return { summary: resolved.error.message, changes: [] };
    }
    const current = context.get(variableSliderStatesAtom);
    const changes: StateChangeItem[] = Object.entries(resolved.updates).map(
      ([name, state]) => ({
        field: `Slider: ${name}`,
        currentValue: formatState(current[name]),
        proposedValue: formatState(state),
      }),
    );
    const panelOpen = context.get(currentBottomPanelAtom) === "Sliders";
    if (!panelOpen) {
      changes.push({
        field: "Sliders panel",
        currentValue: "Closed (sliders not applied)",
        proposedValue: "Open (sliders applied)",
      });
    }
    return {
      summary: `Change ${changes.length - (panelOpen ? 0 : 1)} slider(s)`,
      changes,
      consequences: [
        "Active slider values replace the model's values in simulations while the Sliders panel is open.",
        "The model code is not changed.",
        ...(!panelOpen
          ? [
              "Opening the Sliders panel also applies any sliders that were already on.",
            ]
          : []),
        "Does not run a simulation; the plot keeps the old values until the next run.",
      ],
    };
  },
  getRevertData: (_args, { get }) => ({
    previousSliders: { ...get(variableSliderStatesAtom) },
    previousBottomPanel: get(currentBottomPanelAtom),
  }),
  revert: (revertData, context): ToolExecutionResult => {
    if (!context.get(hasActiveProjectAtom)) return noActiveProjectResult();
    const previous = revertData.previousSliders as SliderStates | undefined;
    if (!previous || typeof previous !== "object") {
      return { success: false, message: "Missing revert data for sliders." };
    }
    context.set(variableSliderStatesAtom, previous);
    context.set(
      currentBottomPanelAtom,
      (revertData.previousBottomPanel as BottomPanel | null) ?? null,
    );
    return {
      success: true,
      message: "Restored the previous slider settings.",
    };
  },
  execute: (args, context): ToolExecutionResult => {
    const resolved = resolveSliderUpdates(args, context);
    if ("error" in resolved) return resolved.error;

    const next = applyUpdates(
      context.get(variableSliderStatesAtom),
      resolved.updates,
    );
    context.set(variableSliderStatesAtom, next);
    context.set(currentBottomPanelAtom, "Sliders");

    return {
      success: true,
      message: `Updated ${Object.keys(resolved.updates).length} slider(s) and opened the Sliders panel. No simulation was run; call run_simulation to see results with these values.`,
      data: {
        activeSliders: next,
      },
    };
  },
};
