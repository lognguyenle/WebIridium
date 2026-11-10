import clsx from "clsx";
import CheckIcon from "@/assets/icons/CheckIcon.svg?react";
import CopyIcon from "@/assets/icons/CopyIcon.svg?react";
import InfoIcon from "@/assets/icons/InfoIcon.svg?react";
import styles from "../ChatPanel.module.css";

export interface MessageToolbarProps {
  isCopied: boolean;
  isInfoActive: boolean;
  onCopy: () => void;
  onOpenInfo: () => void;
}

export const MessageToolbar = ({
  isCopied,
  isInfoActive,
  onCopy,
  onOpenInfo,
}: MessageToolbarProps) => {
  return (
    <div className={styles.messageToolbar}>
      <button
        type="button"
        className={clsx(
          styles.messageToolbarButton,
          isCopied && styles.messageToolbarButtonCopied,
        )}
        onClick={onCopy}
        aria-label="Copy message text"
        title="Copy message"
      >
        {isCopied ? (
          <>
            <CheckIcon width="0.85em" height="0.85em" aria-hidden />
            <span>Copied</span>
          </>
        ) : (
          <>
            <CopyIcon width="0.85em" height="0.85em" aria-hidden />
            <span>Copy</span>
          </>
        )}
      </button>

      <button
        type="button"
        className={clsx(
          styles.messageToolbarButton,
          isInfoActive && styles.messageToolbarButtonActive,
        )}
        onClick={onOpenInfo}
        aria-label="More information"
        title="More information about this response"
        aria-haspopup="dialog"
        aria-expanded={isInfoActive}
      >
        <InfoIcon width="0.85em" height="0.85em" aria-hidden />
        <span>More info</span>
      </button>
    </div>
  );
};

export default MessageToolbar;
