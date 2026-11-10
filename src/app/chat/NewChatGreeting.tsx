import RobotIcon from "@/assets/icons/RobotIcon.svg?react";
import styles from "../ChatPanel.module.css";

export interface NewChatGreetingProps {
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

export const NewChatGreeting = ({
  scrollRef,
  onScroll,
  children,
}: NewChatGreetingProps) => {
  return (
    <div
      className={styles.newChatCenterWrapper}
      ref={scrollRef}
      onScroll={onScroll}
      data-testid="new-chat-center-wrapper"
    >
      <div className={styles.newChatEmptyState}>
        <div className={styles.newChatEmptyIcon}>
          <RobotIcon width="2.2em" height="2.2em" />
        </div>
        <h3 className={styles.newChatEmptyTitle}>New Conversation</h3>
        <p className={styles.newChatEmptySubtitle}>
          Type a message below to begin chatting with the assistant.
        </p>
        <div className={styles.newChatInputContainer}>{children}</div>
      </div>
    </div>
  );
};

export default NewChatGreeting;
