import styles from "../ChatPanel.module.css";
import type { Message } from "./types";
import type { ConfirmationRequest } from "@/features/chat/harness";
import ChatMessageItem from "./ChatMessageItem";

export interface ChatMessageListProps {
  messages: Message[];
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  revertingActionId: string | null;
  onRevertAction: (messageId: string, actionId: string) => void;
  onReapplyAction: (messageId: string, actionId: string) => void;
  pendingConfirmation: {
    request: ConfirmationRequest;
    resolve: (approved: boolean) => void;
    messageId: string;
  } | null;
  onResolveConfirmation: (approved: boolean) => void;
  copiedMessageId: string | null;
  activeInfoMessageId?: string;
  onCopyMessage: (id: string, text: string) => void;
  onOpenInfo: (m: Message) => void;
}

export const ChatMessageList = ({
  messages,
  scrollRef,
  onScroll,
  revertingActionId,
  onRevertAction,
  onReapplyAction,
  pendingConfirmation,
  onResolveConfirmation,
  copiedMessageId,
  activeInfoMessageId,
  onCopyMessage,
  onOpenInfo,
}: ChatMessageListProps) => {
  return (
    <div
      className={styles.messages}
      ref={scrollRef}
      onScroll={onScroll}
      data-testid="chat-messages-container"
    >
      {messages.map((m) => (
        <ChatMessageItem
          key={m.id}
          message={m}
          revertingActionId={revertingActionId}
          onRevertAction={onRevertAction}
          onReapplyAction={onReapplyAction}
          pendingConfirmation={
            pendingConfirmation?.messageId === m.id ? pendingConfirmation : null
          }
          onResolveConfirmation={onResolveConfirmation}
          isCopied={copiedMessageId === m.id}
          isInfoActive={activeInfoMessageId === m.id}
          onCopy={() => onCopyMessage(m.id, m.text)}
          onOpenInfo={() => onOpenInfo(m)}
        />
      ))}
    </div>
  );
};

export default ChatMessageList;
