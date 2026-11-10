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
          <summary className={styles.toolDetailsSummary}>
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

  return (
    <div className={styles.toolActionList}>
      {tools.length > 1 && (
        <div className={styles.toolActionsSummary}>
          <span>
            {tools.length} actions executed across {totalRounds}{" "}
            {totalRounds === 1 ? "round" : "rounds"}
          </span>
        </div>
      )}
      {tools.map((tool, idx) => (
        <ToolActionCard
          key={tool.id || `${tool.name}-${idx}`}
          tool={tool}
          fallbackStep={idx + 1}
        />
      ))}
    </div>
  );
};

export default ToolActionList;
