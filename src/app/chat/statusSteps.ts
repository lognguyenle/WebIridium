/** Most steps kept per message, so a runaway turn can't bloat storage. */
export const MAX_STATUS_STEPS = 50;

/** Adds a progress update to a message's step log, skipping repeats. */
export const appendStatusStep = (
  log: string[] | undefined,
  step: string,
): string[] => {
  const steps = log ?? [];
  if (!step || steps[steps.length - 1] === step) return steps;
  return [...steps, step].slice(-MAX_STATUS_STEPS);
};
