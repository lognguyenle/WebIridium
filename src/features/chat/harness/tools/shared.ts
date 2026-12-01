/**
 * Helpers shared by the agent harness tool modules.
 */

import { type ToolContext, type ToolExecutionResult } from "../types";
import { hasActiveProjectAtom } from "@/globals/project";

export type ToolArgs = Record<string, any>;

/**
 * Reads a numeric argument. Accepts numbers and numeric strings (models
 * sometimes send "50"), so the review dialog and execution agree.
 */
export const toFiniteNumber = (value: unknown): number | undefined => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

export const noActiveProjectResult = (): ToolExecutionResult => ({
  success: false,
  message:
    "No simulation project is currently open. Please open or create a project first.",
  error: "NO_ACTIVE_PROJECT",
});

export const validateHasProject = (
  _args: ToolArgs,
  { get }: ToolContext,
): ToolExecutionResult | null =>
  get(hasActiveProjectAtom) ? null : noActiveProjectResult();
