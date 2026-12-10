import clsx from "clsx";
import type { ExecutedToolRecord } from "@/features/chat/harness";
import styles from "../ChatPanel.module.css";

export interface ToolActionCardProps {
  tool: ExecutedToolRecord;
  fallbackStep?: number;
}

export const ToolActionCard = ({
  tool,
  fallbackStep = 1,
}: ToolActionCardProps) => {
  const isSuccess = tool.result.success !== false;
  const stepNum = tool.step ?? fallbackStep;
  const hasArguments = tool.arguments && Object.keys(tool.arguments).length > 0;
  const hasData = tool.result.data !== undefined;

  return (
    <div
      className={clsx(
        styles.toolActionCard,
        !isSuccess && styles.toolActionCardError,
      )}
    >
      <div className={styles.toolActionHeader}>
        <span className={styles.stepBadge}>Step {stepNum}</span>
        {tool.turn && tool.turn > 1 && (
          <span className={styles.turnBadge}>Round {tool.turn}</span>
        )}
        <span className={styles.toolActionName}>{tool.name}</span>
        <span
          className={clsx(
            styles.statusBadge,
            isSuccess ? styles.statusSuccess : styles.statusError,
          )}
        >
          {isSuccess ? "Success" : "Failed"}
        </span>
      </div>
      <div className={styles.toolActionMessage}>{tool.result.message}</div>
      {(hasArguments || hasData) && (
        <details className={styles.toolDetails}>
          <summary
            className={clsx(styles.disclosure, styles.toolDetailsSummary)}
          >
            View Parameters & Output
          </summary>
          <div className={styles.toolDetailsBody}>
            {hasArguments && (
              <div>
                <div className={styles.toolSectionLabel}>Input Parameters</div>
                <pre className={styles.toolCodeBlock}>
                  {JSON.stringify(tool.arguments, null, 2)}
                </pre>
              </div>
            )}
            {hasData && (
              <div>
                <div className={styles.toolSectionLabel}>Returned Data</div>
                <pre className={styles.toolCodeBlock}>
                  {JSON.stringify(tool.result.data, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
};

export interface ToolActionListProps {
  tools: ExecutedToolRecord[];
}

export const ToolActionList = ({ tools }: ToolActionListProps) => {
  if (tools.length === 0) return null;

  const totalRounds = Math.max(...tools.map((t) => t.turn ?? 1));
  const failed = tools.filter((t) => t.result.success === false).length;

  // Collapsed by default; expanding grows the message instead of opening a
  // scroll box inside it.
  return (
    <details className={styles.toolActionList}>
      <summary className={clsx(styles.disclosure, styles.toolActionsSummary)}>
        {tools.length} {tools.length === 1 ? "action" : "actions"} executed
        {totalRounds > 1 && ` across ${totalRounds} rounds`}
        {failed > 0 && ` · ${failed} failed`}
      </summary>
      <div className={styles.toolActionItems}>
        {tools.map((tool, idx) => (
          <ToolActionCard
            key={tool.id || `${tool.name}-${idx}`}
            tool={tool}
            fallbackStep={idx + 1}
          />
        ))}
      </div>
    </details>
  );
};

export default ToolActionList;
