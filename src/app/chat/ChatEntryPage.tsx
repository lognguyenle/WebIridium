import {
  PROVIDERS,
  type ChatConversation,
  type ProviderId,
} from "@/globals/chat";
import styles from "../ChatPanel.module.css";
import ApiKeyEntryField from "./ApiKeyEntryField";
import { verifyApiKey } from "./keyVerification";
import { PROVIDER_META, type ApiKeys } from "./providerMeta";
import PastConversationCard from "./PastConversationCard";

export interface ChatEntryPageProps {
  apiKeys: ApiKeys;
  setApiKey: (provider: ProviderId, key: string | null) => void;
  chatHistory: ChatConversation[];
  onSelectConversation: (conv: ChatConversation) => void;
  onDeleteConversation: (conv: ChatConversation) => void;
  waitingForReply: boolean;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
}

export const ChatEntryPage = ({
  apiKeys,
  setApiKey,
  chatHistory,
  onSelectConversation,
  onDeleteConversation,
  waitingForReply,
  scrollRef,
  onScroll,
}: ChatEntryPageProps) => {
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
          {PROVIDERS.map((p, i) => (
            <ApiKeyEntryField
              key={p.id}
              label={PROVIDER_META[p.id].keyLabel}
              apiKey={apiKeys[p.id]}
              placeholder={PROVIDER_META[p.id].keyPlaceholder}
              disabled={waitingForReply}
              onSave={async (keyInput) => {
                await verifyApiKey[p.id](keyInput);
                setApiKey(p.id, keyInput);
              }}
              onClear={() => setApiKey(p.id, null)}
              style={i > 0 ? { marginTop: "var(--spacing-5)" } : undefined}
            />
          ))}
        </div>

        <div className={styles.entryPageNote}>
          <span>
            API keys are stored strictly in your browser local storage and
            communicated directly to OpenAI, Anthropic, or Google.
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
