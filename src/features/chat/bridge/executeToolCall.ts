/**
 * Runs one tool call that came from outside the in-app chat (the Claude Code
 * bridge). Follows the same steps as the orchestrator: validate, ask the user
 * for state-changing tools, execute, then attach the state after the action.
 */

import {
  type AgentTool,
  type ConfirmationRequest,
  type ToolContext,
  type ToolExecutionResult,
} from "../harness/types";
import { formatCurrentApplicationState } from "../harness/context/stateSnapshot";

export interface ExecuteToolCallOptions {
  tools: AgentTool[];
  context: ToolContext;
  /** When false, state-changing tools run without asking. */
  requireConfirmation: boolean;
  onConfirmAction: (request: ConfirmationRequest) => Promise<boolean>;
}

export const executeToolCall = async (
  call: { id: string; name: string; arguments: Record<string, any> },
  {
    tools,
    context,
    requireConfirmation,
    onConfirmAction,
  }: ExecuteToolCallOptions,
): Promise<ToolExecutionResult> => {
  const tool = tools.find((t) => t.name === call.name);
  if (!tool) {
    return {
      success: false,
      message: `Unknown tool '${call.name}'. Available tools: [${tools.map((t) => t.name).join(", ")}].`,
      error: "UNKNOWN_TOOL",
    };
  }

  const args =
    call.arguments && typeof call.arguments === "object" ? call.arguments : {};

  try {
    const invalid = tool.validate?.(args, context);
    if (invalid) return invalid;

    if (tool.mutatesState && requireConfirmation) {
      const details = tool.describeChanges?.(args, context);
      const description =
        details?.summary ||
        tool.describeAction?.(args, context) ||
        `Execute ${call.name}`;
      const approved = await onConfirmAction({
        id: call.id,
        toolName: call.name,
        arguments: args,
        description,
        changes: details?.changes,
        consequences: details?.consequences,
      });
      if (!approved) {
        return {
          success: false,
          message: `User declined permission to execute '${call.name}': ${description}.`,
          error: "USER_DECLINED_ACTION",
        };
      }
    }

    const result = await tool.execute(args, context);
    if (tool.mutatesState) {
      result.verifiedPostActionState = formatCurrentApplicationState(context);
    }
    return result;
  } catch (err: unknown) {
    return {
      success: false,
      message: `Tool execution failed: ${err instanceof Error ? err.message : String(err)}`,
      error: String(err),
    };
  }
};
