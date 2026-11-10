import type { ChatConversation } from "@/globals/chat";
import styles from "../ChatPanel.module.css";
import ApiKeyEntryField from "./ApiKeyEntryField";
import { verifyOpenAiKey, verifyClaudeKey } from "./keyVerification";
import PastConversationCard from "./PastConversationCard";

export interface ChatEntryPageProps {
  openAiApiKey: string | null;
  setOpenAiApiKey: (key: string | null) => void;
  claudeApiKey: string | null;
  setClaudeApiKey: (key: string | null) => void;
  chatHistory: ChatConversation[];
  onSelectConversation: (conv: ChatConversation) => void;
  onDeleteConversation: (conv: ChatConversation) => void;
  waitingForReply: boolean;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
}

export const ChatEntryPage = ({
  openAiApiKey,
  setOpenAiApiKey,
  claudeApiKey,
  setClaudeApiKey,
  chatHistory,
  onSelectConversation,
  onDeleteConversation,
  waitingForReply,
  scrollRef,
  onScroll,
}: ChatEntryPageProps) => {
  const handleSaveOpenAiKey = async (keyInput: string) => {
    await verifyOpenAiKey(keyInput);
    setOpenAiApiKey(keyInput);
  };

  const handleSaveClaudeKey = async (keyInput: string) => {
    await verifyClaudeKey(keyInput);
    setClaudeApiKey(keyInput);
  };

  return (
    <div
      className={styles.entryPageContainer}
      ref={scrollRef}
      onScroll={onScroll}
    >
      <div className={styles.entryPageHeader}>
        <div className={styles.entryPageBadge}>Setup Required</div>
        <h2 className={styles.entryPageTitle}>Welcome to WebIridium AI</h2>
        <p className={styles.entryPageSubtitle}>
          An AI assistant capable of creating and debugging Antimony models,
          running time-course simulations, configuring parameter scans, and
          curating interactive plots.
        </p>
      </div>

      <div className={styles.entryPageCard}>
        <div className={styles.entryPageCardHeader}>
          <span className={styles.entryPageCardTitle}>API Key Setup</span>
          <span className={styles.entryPageCardDesc}>
            Enter an API key below to get started with the assistant.
          </span>
        </div>

        <div className={styles.entryPageFields}>
          <ApiKeyEntryField
            label="OpenAI API Key"
            apiKey={openAiApiKey}
            placeholder="Enter OpenAI API key (sk-...)"
            disabled={waitingForReply}
            onSave={handleSaveOpenAiKey}
            onClear={() => setOpenAiApiKey(null)}
          />

          <ApiKeyEntryField
            label="Claude API Key"
            apiKey={claudeApiKey}
            placeholder="Enter Claude API key (sk-...)"
            disabled={waitingForReply}
            onSave={handleSaveClaudeKey}
            onClear={() => setClaudeApiKey(null)}
            style={{ marginTop: "var(--spacing-2)" }}
          />
        </div>

        <div className={styles.entryPageNote}>
          <span>
            API keys are stored strictly in your browser local storage and
            communicated directly to OpenAI or Anthropic.
          </span>
        </div>
      </div>

      {chatHistory.length > 0 && (
        <div className={styles.entryPageHistorySection}>
          <div className={styles.pastConversationsHeader}>
            <span className={styles.pastConversationsTitle}>
              Saved Conversations
            </span>
            <span className={styles.pastConversationsCount}>
              {chatHistory.length}
            </span>
          </div>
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
        </div>
      )}
    </div>
  );
};

export default ChatEntryPage;
