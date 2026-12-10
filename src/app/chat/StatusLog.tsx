import styles from "../ChatPanel.module.css";

export interface StatusLogProps {
  steps: string[];
  /**
   * While the reply is running, the newest step is shown by the live status
   * line, so only the earlier ones are listed here.
   */
  running: boolean;
}

/**
 * The progress updates a reply went through ("Analyzing request...",
 * "Running the simulation..."). Listed while the reply runs, then
 * kept with the reply as a collapsed "N steps taken" log.
 */
export const StatusLog = ({ steps, running }: StatusLogProps) => {
  if (running) {
    const earlier = steps.slice(0, -1);
    if (earlier.length === 0) return null;
    return (
      <ol className={styles.statusLogList} aria-label="Completed steps">
        {earlier.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
    );
  }

  if (steps.length === 0) return null;
  return (
    <details className={styles.statusLog}>
      <summary className={styles.disclosure}>
        {steps.length} {steps.length === 1 ? "step" : "steps"} taken
      </summary>
      <ol className={styles.statusLogList}>
        {steps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
    </details>
  );
};

export default StatusLog;
