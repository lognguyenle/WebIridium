import { useEffect, useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import clsx from "clsx";
import {
  systemPromptAtom,
  DEFAULT_SYSTEM_PROMPT,
  claudeMaxOutputTokensAtom,
  openAiMaxOutputTokensAtom,
  geminiMaxOutputTokensAtom,
  modelAtom,
  getModelProvider,
  PROVIDERS,
  type ProviderId,
} from "@/globals/chat";
import CrossIcon from "@/assets/icons/CrossIcon.svg?react";
import IconButton from "@/components/IconButton";
import styles from "../ChatPanel.module.css";
import ApiKeyEntryField from "./ApiKeyEntryField";
import TokenLimitField from "./TokenLimitField";
import ClaudeCodeBridgeSettings from "./ClaudeCodeBridgeSettings";
import { verifyApiKey } from "./keyVerification";
import { PROVIDER_META, type ApiKeys } from "./providerMeta";

export interface ChatSettingsProps {
  apiKeys: ApiKeys;
  setApiKey: (provider: ProviderId, key: string | null) => void;
  confirmToolActions: boolean;
  setConfirmToolActions: (val: boolean) => void;
  showDebugDetails: boolean;
  setShowDebugDetails: (val: boolean) => void;
  onClose: () => void;
  waitingForReply: boolean;
}

export const ChatSettings = ({
  apiKeys,
  setApiKey,
  confirmToolActions,
  setConfirmToolActions,
  showDebugDetails,
  setShowDebugDetails,
  onClose,
  waitingForReply,
}: ChatSettingsProps) => {
  const [systemPrompt, setSystemPrompt] = useAtom(systemPromptAtom);
  const [promptInput, setPromptInput] = useState(systemPrompt);

  const [claudeMaxOutputTokens, setClaudeMaxOutputTokens] = useAtom(
    claudeMaxOutputTokensAtom,
  );
  const [openAiMaxOutputTokens, setOpenAiMaxOutputTokens] = useAtom(
    openAiMaxOutputTokensAtom,
  );
  const [geminiMaxOutputTokens, setGeminiMaxOutputTokens] = useAtom(
    geminiMaxOutputTokensAtom,
  );
  const tokenLimits: Record<
    ProviderId,
    { value: number | null; set: (v: number | null) => void }
  > = {
    anthropic: { value: claudeMaxOutputTokens, set: setClaudeMaxOutputTokens },
    openai: { value: openAiMaxOutputTokens, set: setOpenAiMaxOutputTokens },
    google: { value: geminiMaxOutputTokens, set: setGeminiMaxOutputTokens },
  };

  // Open on the provider of the model currently in use
  const model = useAtomValue(modelAtom);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>(() =>
    getModelProvider(model),
  );

  // Sync local state when global state changes (e.g. reset)
  useEffect(() => {
    setPromptInput(systemPrompt);
  }, [systemPrompt]);

  const handleSavePrompt = () => {
    setSystemPrompt(promptInput);
  };

  const handleResetPrompt = () => {
    setPromptInput(DEFAULT_SYSTEM_PROMPT);
    setSystemPrompt(DEFAULT_SYSTEM_PROMPT);
  };

  const hasKey = (id: ProviderId) => Boolean(apiKeys[id]);
  const meta = PROVIDER_META[selectedProvider];

  return (
    <div className={styles.settingsPanel}>
      <div className={styles.settingsHeader}>
        <h3 className={styles.settingsTitle}>Settings</h3>
        <IconButton label="Close settings" onClick={onClose}>
          <CrossIcon width="1em" height="1em" aria-hidden />
        </IconButton>
      </div>

      <div className={styles.settingsSection}>
        <div className={styles.settingsLabel} id="chat-providers-label">
          Providers
        </div>
        <div
          className={styles.providerTabs}
          role="tablist"
          aria-labelledby="chat-providers-label"
        >
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              id={`chat-provider-tab-${p.id}`}
              aria-selected={selectedProvider === p.id}
              aria-controls="chat-provider-panel"
              className={clsx(
                styles.providerTab,
                selectedProvider === p.id && styles.providerTabActive,
              )}
              onClick={() => setSelectedProvider(p.id)}
            >
              {p.label}
              <span
                className={clsx(
                  styles.providerKeyDot,
                  hasKey(p.id) && styles.providerKeyDotActive,
                )}
                aria-label={hasKey(p.id) ? "API key set" : "No API key"}
              />
            </button>
          ))}
        </div>

        <div
          id="chat-provider-panel"
          role="tabpanel"
          aria-labelledby={`chat-provider-tab-${selectedProvider}`}
          className={styles.providerPanel}
        >
          <ApiKeyEntryField
            key={`key-${selectedProvider}`}
            label={meta.keyLabel}
            apiKey={apiKeys[selectedProvider]}
            placeholder={meta.keyPlaceholder}
            disabled={waitingForReply}
            onSave={async (keyInput) => {
              await verifyApiKey[selectedProvider](keyInput);
              setApiKey(selectedProvider, keyInput);
            }}
            onClear={() => setApiKey(selectedProvider, null)}
          />
          <TokenLimitField
            key={`tokens-${selectedProvider}`}
            providerLabel={
              PROVIDERS.find((p) => p.id === selectedProvider)!.label
            }
            value={tokenLimits[selectedProvider].value}
            defaultValue={meta.defaultMaxOutputTokens}
            onChange={tokenLimits[selectedProvider].set}
            disabled={waitingForReply}
          />

          <div className={styles.settingsNote}>
            API keys are stored locally and never shared.
          </div>
        </div>
      </div>

      <div className={styles.settingsSection}>
        <div className={styles.settingsLabel}>System Prompt</div>
        <textarea
          className={styles.settingsTextarea}
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder="Enter system prompt..."
          rows={4}
          disabled={waitingForReply}
        />
        <div className={styles.settingsActions}>
          <button
            className={styles.secondaryButton}
            onClick={handleResetPrompt}
            disabled={waitingForReply || promptInput === DEFAULT_SYSTEM_PROMPT}
          >
            Reset to Default
          </button>
          <button
            className={styles.primaryButton}
            onClick={handleSavePrompt}
            disabled={waitingForReply || promptInput === systemPrompt}
          >
            Save Prompt
          </button>
        </div>
      </div>

      <div className={styles.settingsSection}>
        <div className={styles.settingsLabel}>Agent Safety & Confirmation</div>
        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={confirmToolActions}
            onChange={(e) => setConfirmToolActions(e.target.checked)}
            disabled={waitingForReply}
          />
          Ask for user confirmation before executing actions that modify
          simulation state
        </label>
      </div>

      <ClaudeCodeBridgeSettings />

      <div className={styles.settingsSection}>
        <div className={styles.settingsLabel}>Diagnostics & Debugging</div>
        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={showDebugDetails}
            onChange={(e) => setShowDebugDetails(e.target.checked)}
            disabled={waitingForReply}
          />
          Show debug diagnostics and execution logs in conversation
        </label>
      </div>
    </div>
  );
};

export default ChatSettings;
