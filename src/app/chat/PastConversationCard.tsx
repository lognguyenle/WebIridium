import { useEffect, useState } from "react";
import clsx from "clsx";
import TrashIcon from "@/assets/icons/TrashIcon.svg?react";
import { Tooltip } from "@/components/Tooltip";
import { timeToRoundedAgoText } from "@/features/formatUtils";
import type { ChatConversation } from "@/globals/chat";
import styles from "../ChatPanel.module.css";

export interface PastConversationCardProps {
  conv: ChatConversation;
  onSelect: () => void;
  onDelete: () => void;
  disabled?: boolean;
}

export const PastConversationCard = ({
  conv,
  onSelect,
  onDelete,
  disabled,
}: PastConversationCardProps) => {
  const [timestampMs, setTimestampMs] = useState(() => Date.now());
  const time = timeToRoundedAgoText(
    timestampMs - conv.unixTimestampMs,
  ).toLowerCase();

  useEffect(() => {
    const id = setInterval(() => {
      setTimestampMs(Date.now());
    }, 60 * 1_000);

    return () => clearInterval(id);
  }, []);

  const messageCount = conv.messages.length;
  const firstUserMessage = conv.messages
    .find((m) => m.role === "user")
    ?.text?.trim();
  const lastMessage = conv.messages[conv.messages.length - 1]?.text?.trim();
  const previewText = firstUserMessage || lastMessage || "";

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      className={clsx(
        styles.pastConversationCard,
        disabled && styles.pastConversationCardDisabled,
      )}
      onClick={() => {
        if (!disabled) onSelect();
      }}
      onKeyDown={(e) => {
        if (!disabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onSelect();
        }
      }}
      aria-label={`Open conversation: ${conv.title || "Untitled Conversation"}`}
    >
      <div className={styles.pastConversationCardHeader}>
        <span className={styles.pastConversationCardTitle}>
          {conv.title || "Untitled Conversation"}
        </span>
        <div className={styles.pastConversationCardActions}>
          <span className={styles.pastConversationCardTime}>{time}</span>
          <Tooltip text="Delete Conversation">
            <button
              type="button"
              className={styles.pastConversationCardDelete}
              aria-label={`Delete conversation ${conv.title || "Untitled Conversation"}`}
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
            >
              <TrashIcon width="0.85em" height="0.85em" aria-hidden />
            </button>
          </Tooltip>
        </div>
      </div>
      <div className={styles.pastConversationCardFooter}>
        <span className={styles.pastConversationCardCount}>
          {messageCount} {messageCount === 1 ? "message" : "messages"}
        </span>
        {previewText && (
          <span className={styles.pastConversationCardPreview}>
            -{" "}
            {previewText.length > 55
              ? `${previewText.slice(0, 55)}...`
              : previewText}
          </span>
        )}
      </div>
    </div>
  );
};

export default PastConversationCard;
