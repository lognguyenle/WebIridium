import { useRef, useState } from "react";
import ChevronDownIcon from "@/assets/icons/ChevronDownIcon.svg?react";
import PencilIcon from "@/assets/icons/PencilIcon.svg?react";
import CheckIcon from "@/assets/icons/CheckIcon.svg?react";
import CrossIcon from "@/assets/icons/CrossIcon.svg?react";
import IconButton from "@/components/IconButton";
import styles from "../ChatPanel.module.css";

export interface ConversationTitleBarProps {
  title?: string;
  hasActiveConversation: boolean;
  onBack: () => void;
  onRename: (newTitle: string) => void;
}

export const ConversationTitleBar = ({
  title,
  hasActiveConversation,
  onBack,
  onRename,
}: ConversationTitleBarProps) => {
  const [renameInput, setRenameInput] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const confirmRename = () => {
    const input = renameInputRef.current;
    if (input && hasActiveConversation) {
      const trimmed = input.value.trim();
      if (trimmed) {
        onRename(trimmed);
      }
      setRenameInput(null);
    }
  };

  const handleRenameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setRenameInput(null);
    } else if (e.key === "Enter") {
      confirmRename();
    }
  };

  return (
    <div className={styles.conversationTitleBar}>
      <button
        type="button"
        className={styles.backButton}
        onClick={onBack}
        aria-label="Back to conversations"
        title="Back to conversations"
      >
        <ChevronDownIcon
          width="0.85em"
          height="0.85em"
          style={{ transform: "rotate(90deg)" }}
          aria-hidden
        />
        <span>All Chats</span>
      </button>

      <div className={styles.conversationTitleDivider} />

      {renameInput === null ? (
        <button
          type="button"
          className={styles.conversationTitleTrigger}
          onClick={() => {
            if (hasActiveConversation) {
              setRenameInput(title ?? "");
            }
          }}
          disabled={!hasActiveConversation}
        >
          <span className={styles.conversationTitleText}>
            {title || "New Conversation"}
          </span>
          {hasActiveConversation && (
            <PencilIcon
              className={styles.conversationTitlePencil}
              width="0.85em"
              height="0.85em"
            />
          )}
        </button>
      ) : (
        <div className={styles.conversationTitleInputContainer}>
          <input
            ref={renameInputRef}
            type="text"
            placeholder="Conversation name"
            className={styles.conversationTitleInput}
            autoFocus
            autoComplete="off"
            value={renameInput}
            onFocus={(e) => e.target.select()}
            onBlur={() => setRenameInput(null)}
            onChange={(e) => setRenameInput(e.target.value)}
            onKeyDown={handleRenameKeyDown}
          />
          <IconButton
            label="Confirm"
            onClick={confirmRename}
            onPointerDown={(e) => e.preventDefault()}
          >
            <CheckIcon width="1em" height="1em" />
          </IconButton>
          <IconButton
            label="Cancel"
            onClick={() => setRenameInput(null)}
            onPointerDown={(e) => e.preventDefault()}
          >
            <CrossIcon width="1em" height="1em" />
          </IconButton>
        </div>
      )}
    </div>
  );
};

export default ConversationTitleBar;
