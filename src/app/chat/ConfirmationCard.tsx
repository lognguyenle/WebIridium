import type { ConfirmationRequest } from "@/features/chat/harness";
import styles from "../ChatPanel.module.css";

export interface ConfirmationCardProps {
  request: ConfirmationRequest;
  onResolve: (approved: boolean) => void;
}

export const ConfirmationCard = ({
  request,
  onResolve,
}: ConfirmationCardProps) => {
  return (
    <div className={styles.confirmationCard}>
      <div className={styles.confirmationHeader}>
        <span className={styles.confirmationTitle}>
          Commit Workbench Change
        </span>
        <span className={styles.confirmationToolName}>{request.toolName}</span>
      </div>
      <div className={styles.confirmationBody}>
        <p className={styles.confirmationDescription}>{request.description}</p>
        {request.changes && request.changes.length > 0 && (
          <div className={styles.changeTable}>
            <div className={styles.changeTableHeader}>
              <span>Property</span>
              <span>Current</span>
              <span></span>
              <span>Proposed</span>
            </div>
            {request.changes.map((c, idx) => (
              <div key={idx} className={styles.changeTableRow}>
                <span className={styles.changeField}>{c.field}</span>
                <span className={styles.changeCurrent}>{c.currentValue}</span>
                <span className={styles.changeArrow}>-&gt;</span>
                <span className={styles.changeProposed}>{c.proposedValue}</span>
              </div>
            ))}
          </div>
        )}
        {request.consequences && request.consequences.length > 0 && (
          <div className={styles.consequencesContainer}>
            <span className={styles.consequencesLabel}>Expected Effects:</span>
            <ul className={styles.consequencesList}>
              {request.consequences.map((eff, i) => (
                <li key={i}>{eff}</li>
              ))}
            </ul>
          </div>
        )}
        {request.arguments && Object.keys(request.arguments).length > 0 && (
          <details className={styles.confirmationDetails}>
            <summary className={styles.disclosure}>View Raw Parameters</summary>
            <pre className={styles.toolCodeBlock}>
              {JSON.stringify(request.arguments, null, 2)}
            </pre>
          </details>
        )}
      </div>
      <div className={styles.confirmationActions}>
        <button
          className={styles.rejectButton}
          onClick={() => onResolve(false)}
        >
          Discard
        </button>
        <button
          className={styles.approveButton}
          onClick={() => onResolve(true)}
        >
          Commit Change
        </button>
      </div>
    </div>
  );
};

export default ConfirmationCard;
