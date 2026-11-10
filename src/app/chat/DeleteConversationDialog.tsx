import styles from "../ChatPanel.module.css";

export interface DeleteConversationDialogProps {
  title?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const DeleteConversationDialog = ({
  title,
  onConfirm,
  onCancel,
}: DeleteConversationDialogProps) => {
  return (
    <div className={styles.confirmOverlay}>
      <div className={styles.confirmDialog}>
        <p>
          Are you sure you want to delete &quot;
          {title || "this conversation"}&quot;?
        </p>
        <div className={styles.confirmActions}>
          <button className={styles.dangerButton} onClick={onConfirm}>
            Delete
          </button>
          <button className={styles.secondaryButton} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeleteConversationDialog;
