/**
 * Plain-language names for the agent's tools, shown in the reply's step log
 * while a tool runs (e.g. "Running the simulation...").
 */
export const TOOL_PROGRESS_LABELS: Record<string, string> = {
  get_application_state: "Checking the current project",
  update_antimony_model: "Editing the model",
  configure_time_course: "Setting up the time course",
  configure_parameter_scan: "Setting up the parameter scan",
  select_simulator: "Switching the simulator",
  run_simulation: "Running the simulation",
  read_simulation_results: "Reading the simulation results",
  curate_plot_display: "Choosing what to plot",
  set_sliders: "Adjusting the sliders",
  save_project: "Saving the project",
};

/** The step-log label for a tool; unknown tools get a readable fallback. */
export const toolProgressLabel = (toolName: string): string =>
  TOOL_PROGRESS_LABELS[toolName] ??
  `Using ${toolName.replace(/[_-]+/g, " ").trim() || "a tool"}`;
