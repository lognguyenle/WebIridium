import PlusIcon from "@/assets/icons/PlusIcon.svg?react";
import type { ChatConversation } from "@/globals/chat";
import styles from "../ChatPanel.module.css";
import PastConversationCard from "./PastConversationCard";

export interface ChatStartupViewProps {
  chatHistory: ChatConversation[];
  waitingForReply: boolean;
  onNewChat: () => void;
  onSelectConversation: (conv: ChatConversation) => void;
  onDeleteConversation: (conv: ChatConversation) => void;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
}

export const ChatStartupView = ({
  chatHistory,
  waitingForReply,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  scrollRef,
  onScroll,
}: ChatStartupViewProps) => {
  return (
    <div
      className={styles.messages}
      ref={scrollRef}
      onScroll={onScroll}
      data-testid="chat-messages-container"
    >
      <div className={styles.emptyChatContainer}>
        <button
          type="button"
          className={styles.newChatOption}
          onClick={onNewChat}
          disabled={waitingForReply}
          aria-label="Start new conversation"
        >
          <div className={styles.newChatIconContainer}>
            <PlusIcon width="1.1em" height="1.1em" aria-hidden />
          </div>
          <div className={styles.newChatTextContainer}>
            <span className={styles.newChatTitle}>New Conversation</span>
            <span className={styles.newChatSubtitle}>
              Start a fresh chat with the assistant
            </span>
          </div>
        </button>

        <div className={styles.pastConversationsSection}>
          <div className={styles.pastConversationsHeader}>
            <span className={styles.pastConversationsTitle}>
              Past Conversations
            </span>
            {chatHistory.length > 0 && (
              <span className={styles.pastConversationsCount}>
                {chatHistory.length}
              </span>
            )}
          </div>

          {chatHistory.length === 0 ? (
            <div className={styles.emptyHistoryPlaceholder}>
              <span className={styles.emptyHistoryTitle}>
                No past conversations yet
              </span>
              <span className={styles.emptyHistoryHint}>
                Click New Conversation above to start a chat.
              </span>
            </div>
          ) : (
            <div className={styles.pastConversationsList}>
              {chatHistory
                .slice()
                .reverse()
                .map((conv) => (
                  <PastConversationCard
                    key={conv.id}
                    conv={conv}
                    onSelect={() => onSelectConversation(conv)}
                    onDelete={() => onDeleteConversation(conv)}
                    disabled={waitingForReply}
                  />
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ChatStartupView;
