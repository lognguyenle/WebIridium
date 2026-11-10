import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import PulseLoader from "@/components/PulseLoader";
import type { ConfirmationRequest } from "@/features/chat/harness";
import styles from "../ChatPanel.module.css";
import type { Message } from "./types";
import ToolActionList from "./ToolActionCard";
import CommittedActionsList from "./CommittedActionCard";
import ConfirmationCard from "./ConfirmationCard";
import CodeBlock from "./CodeBlock";
import MathEquation from "./MathEquation";
import MessageToolbar from "./MessageToolbar";

export interface ChatMessageItemProps {
  message: Message;
  revertingActionId: string | null;
  onRevertAction: (messageId: string, actionId: string) => void;
  onReapplyAction: (messageId: string, actionId: string) => void;
  pendingConfirmation: {
    request: ConfirmationRequest;
    resolve: (approved: boolean) => void;
    messageId: string;
  } | null;
  onResolveConfirmation: (approved: boolean) => void;
  isCopied: boolean;
  isInfoActive: boolean;
  onCopy: () => void;
  onOpenInfo: () => void;
}

export const ChatMessageItem = ({
  message,
  revertingActionId,
  onRevertAction,
  onReapplyAction,
  pendingConfirmation,
  onResolveConfirmation,
  isCopied,
  isInfoActive,
  onCopy,
  onOpenInfo,
}: ChatMessageItemProps) => {
  return (
    <div
      className={clsx(
        styles.message,
        message.role === "user" ? styles.messageUser : styles.messageLlm,
      )}
    >
      <div
        data-testid="chat-message"
        className={clsx(
          styles.messageBubble,
          message.thinking && styles.thinkingBubble,
          message.isError && styles.errorBubble,
        )}
      >
        {message.executedTools && message.executedTools.length > 0 && (
          <ToolActionList tools={message.executedTools} />
        )}

        {message.committedActions && message.committedActions.length > 0 && (
          <CommittedActionsList
            messageId={message.id}
            actions={message.committedActions}
            revertingActionId={revertingActionId}
            onRevertAction={onRevertAction}
            onReapplyAction={onReapplyAction}
          />
        )}

        {message.thinking ? (
          <div className={styles.thinkingWrapper}>
            <div className={styles.thinkingContainer}>
              <PulseLoader size="8px" spacing="6px" />
              <span className={styles.thinkingStatusText}>
                {message.statusText || "Thinking..."}
              </span>
            </div>
            {pendingConfirmation && (
              <ConfirmationCard
                request={pendingConfirmation.request}
                onResolve={onResolveConfirmation}
              />
            )}
          </div>
        ) : message.role === "llm" ? (
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[
              [
                rehypeSanitize,
                {
                  ...defaultSchema,
                  attributes: {
                    ...defaultSchema.attributes,
                    div: [
                      ...(defaultSchema.attributes?.div || []),
                      ["className", "math", "math-display"],
                    ],
                    span: [
                      ...(defaultSchema.attributes?.span || []),
                      ["className", "math", "math-inline"],
                    ],
                    code: [
                      ...(defaultSchema.attributes?.code || []),
                      "className",
                    ],
                  },
                },
              ],
              [rehypeKatex, { output: "mathml" }],
            ]}
            components={{
              code: CodeBlock,
              // @ts-expect-error: math is not in Components type
              math: MathEquation,
            }}
          >
            {message.text}
          </ReactMarkdown>
        ) : (
          <div className={styles.plainText}>{message.text}</div>
        )}

        {message.role === "llm" && !message.thinking && (
          <MessageToolbar
            isCopied={isCopied}
            isInfoActive={isInfoActive}
            onCopy={onCopy}
            onOpenInfo={onOpenInfo}
          />
        )}
      </div>
    </div>
  );
};

export default ChatMessageItem;
