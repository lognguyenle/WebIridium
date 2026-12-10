import clsx from "clsx";
import type { CommittedActionRecord } from "@/features/chat/harness";
import styles from "../ChatPanel.module.css";
import { isActionInProject } from "./useChatEngine";

export interface CommittedActionCardProps {
  messageId: string;
  action: CommittedActionRecord;
  isReverting: boolean;
  currentProjectId: string | null;
  onRevertAction: (messageId: string, actionId: string) => void;
  onReapplyAction: (messageId: string, actionId: string) => void;
}

export const CommittedActionCard = ({
  messageId,
  action,
  isReverting,
  currentProjectId,
  onRevertAction,
  onReapplyAction,
}: CommittedActionCardProps) => {
  const inProject = isActionInProject(action, currentProjectId);
  const canRevert =
    inProject && action.status === "committed" && Boolean(action.revertData);
  const canReapply = inProject && action.status === "reverted";
  const showProjectNotice =
    !inProject &&
    (action.status === "reverted" ||
      (action.status === "committed" && Boolean(action.revertData)));

  return (
    <div
      className={clsx(
        styles.committedActionCard,
        action.status === "committed" && styles.actionStatusCommitted,
        action.status === "discarded" && styles.actionStatusDiscarded,
        action.status === "reverted" && styles.actionStatusReverted,
      )}
    >
      <div className={styles.committedActionHeader}>
        <span className={styles.committedActionTitle}>
          {action.status === "committed"
            ? "Committed Action"
            : action.status === "reverted"
              ? "Reverted Action"
              : "Discarded Action"}
        </span>
        <span className={styles.committedActionToolName}>
          {action.toolName}
        </span>
        <span
          className={clsx(
            styles.actionStatusBadge,
            action.status === "committed" && styles.badgeCommitted,
            action.status === "discarded" && styles.badgeDiscarded,
            action.status === "reverted" && styles.badgeReverted,
          )}
        >
          {action.status === "committed"
            ? "Committed"
            : action.status === "reverted"
              ? "Reverted"
              : "Discarded"}
        </span>
      </div>
      <p className={styles.committedActionDescription}>{action.description}</p>
      {action.changes && action.changes.length > 0 && (
        <div className={styles.changeTable}>
          <div className={styles.changeTableHeader}>
            <span>Property</span>
            <span>Current</span>
            <span></span>
            <span>Proposed</span>
          </div>
          {action.changes.map((c, idx) => (
            <div key={idx} className={styles.changeTableRow}>
              <span className={styles.changeField}>{c.field}</span>
              <span className={styles.changeCurrent}>{c.currentValue}</span>
              <span className={styles.changeArrow}>-&gt;</span>
              <span className={styles.changeProposed}>{c.proposedValue}</span>
            </div>
          ))}
        </div>
      )}
      {action.consequences && action.consequences.length > 0 && (
        <div className={styles.consequencesContainer}>
          <span className={styles.consequencesLabel}>Expected Effects:</span>
          <ul className={styles.consequencesList}>
            {action.consequences.map((eff, i) => (
              <li key={i}>{eff}</li>
            ))}
          </ul>
        </div>
      )}
      {action.arguments && Object.keys(action.arguments).length > 0 && (
        <details className={styles.confirmationDetails}>
          <summary className={styles.disclosure}>View Raw Parameters</summary>
          <pre className={styles.toolCodeBlock}>
            {JSON.stringify(action.arguments, null, 2)}
          </pre>
        </details>
      )}
      {(canRevert || canReapply) && (
        <div className={styles.committedActionFooter}>
          {canRevert && (
            <button
              type="button"
              className={styles.revertButton}
              disabled={isReverting}
              onClick={() => onRevertAction(messageId, action.id)}
            >
              {isReverting ? "Reverting..." : "Revert Change"}
            </button>
          )}
          {canReapply && (
            <button
              type="button"
              className={styles.reapplyButton}
              disabled={isReverting}
              onClick={() => onReapplyAction(messageId, action.id)}
            >
              {isReverting ? "Applying..." : "Re-apply Change"}
            </button>
          )}
        </div>
      )}
      {showProjectNotice && (
        <div className={styles.committedActionFooter}>
          <span>
            Revert unavailable: this change was made in a different project (or
            the conversation was imported).
          </span>
        </div>
      )}
    </div>
  );
};

export interface CommittedActionsListProps {
  messageId: string;
  actions: CommittedActionRecord[];
  revertingActionId: string | null;
  currentProjectId: string | null;
  onRevertAction: (messageId: string, actionId: string) => void;
  onReapplyAction: (messageId: string, actionId: string) => void;
}

export const CommittedActionsList = ({
  messageId,
  actions,
  revertingActionId,
  currentProjectId,
  onRevertAction,
  onReapplyAction,
}: CommittedActionsListProps) => {
  if (actions.length === 0) return null;

  return (
    <div className={styles.committedActionsList}>
      {actions.map((action) => (
        <CommittedActionCard
          key={action.id}
          messageId={messageId}
          action={action}
          isReverting={revertingActionId === action.id}
          currentProjectId={currentProjectId}
          onRevertAction={onRevertAction}
          onReapplyAction={onReapplyAction}
        />
      ))}
    </div>
  );
};

export default CommittedActionsList;
