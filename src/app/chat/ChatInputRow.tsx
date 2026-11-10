import { useEffect, useRef } from "react";
import clsx from "clsx";
import SendIcon from "@/assets/icons/SendIcon.svg?react";
import Select from "@/components/input/Select";
import { AVAILABLE_MODELS } from "@/globals/chat";
import styles from "../ChatPanel.module.css";

export interface ChatInputRowProps {
  input: string;
  onChangeInput: (val: string) => void;
  onSendMessage: () => void;
  waitingForReply: boolean;
  isClaude: boolean;
  hasOpenAiKey: boolean;
  hasClaudeKey: boolean;
  model: string;
  onChangeModel: (model: string) => void;
  isCentered?: boolean;
  autoFocus?: boolean;
}

export const ChatInputRow = ({
  input,
  onChangeInput,
  onSendMessage,
  waitingForReply,
  isClaude,
  hasOpenAiKey,
  hasClaudeKey,
  model,
  onChangeModel,
  isCentered = false,
  autoFocus = false,
}: ChatInputRowProps) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isKeyMissing = isClaude ? !hasClaudeKey : !hasOpenAiKey;

  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";

    const computedStyle = window.getComputedStyle(ta);
    const maxHeightStr = computedStyle.maxHeight || "0px";
    const maxHeight = parseFloat(maxHeightStr.replace("px", "")) || Infinity;

    const newHeight = Math.min(ta.scrollHeight, maxHeight);
    ta.style.height = `${newHeight}px`;
    ta.style.overflow = ta.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [input]);

  return (
    <div
      className={clsx(styles.inputRow, isCentered && styles.inputRowCentered)}
    >
      <div className={styles.inputColumn}>
        <div className={styles.inputWrapper}>
          {isKeyMissing && (
            <div className={styles.overlay} aria-hidden="true">
              <div className={styles.overlayContent}>
                <div>
                  Please enter {isClaude ? "a Claude" : "an OpenAI"} API key in
                  settings
                </div>
              </div>
            </div>
          )}

          <textarea
            ref={textareaRef}
            className={styles.input}
            placeholder="Type a message..."
            aria-label="Message input"
            value={input}
            onChange={(e) => onChangeInput(e.target.value)}
            disabled={waitingForReply || isKeyMissing}
          />
        </div>
        <div className={styles.inputToolbar}>
          <Select
            name="Model"
            value={model}
            onChange={onChangeModel}
            options={Object.fromEntries(
              AVAILABLE_MODELS.map((m) => [m.name, m.id]),
            )}
            className={styles.modelSelector}
            aria-label="Select Model"
          />
          <button
            id="chat-enter-button"
            className={styles.sendButton}
            aria-label="Send message"
            onClick={onSendMessage}
            disabled={waitingForReply || isKeyMissing || !input.trim()}
          >
            <SendIcon width="1em" height="1em" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChatInputRow;
