import { useEffect, useState } from "react";
import { useAtom } from "jotai";
import { systemPromptAtom, DEFAULT_SYSTEM_PROMPT } from "@/globals/chat";
import CrossIcon from "@/assets/icons/CrossIcon.svg?react";
import styles from "../ChatPanel.module.css";
import ApiKeyEntryField from "./ApiKeyEntryField";
import { verifyOpenAiKey, verifyClaudeKey } from "./keyVerification";

export interface ChatSettingsProps {
  openAiApiKey: string | null;
  setOpenAiApiKey: (key: string | null) => void;
  claudeApiKey: string | null;
  setClaudeApiKey: (key: string | null) => void;
  confirmToolActions: boolean;
  setConfirmToolActions: (val: boolean) => void;
  showDebugDetails: boolean;
  setShowDebugDetails: (val: boolean) => void;
  onClose: () => void;
  waitingForReply: boolean;
}

export const ChatSettings = ({
  openAiApiKey,
  setOpenAiApiKey,
  claudeApiKey,
  setClaudeApiKey,
  confirmToolActions,
  setConfirmToolActions,
  showDebugDetails,
  setShowDebugDetails,
  onClose,
  waitingForReply,
}: ChatSettingsProps) => {
  const [systemPrompt, setSystemPrompt] = useAtom(systemPromptAtom);
  const [promptInput, setPromptInput] = useState(systemPrompt);

  // Sync local state when global state changes (e.g. reset)
  useEffect(() => {
    setPromptInput(systemPrompt);
  }, [systemPrompt]);

  const verifyAndSaveOpenAiKey = async (keyInput: string) => {
    await verifyOpenAiKey(keyInput);
    setOpenAiApiKey(keyInput);
  };

  const verifyAndSaveClaudeKey = async (keyInput: string) => {
    await verifyClaudeKey(keyInput);
    setClaudeApiKey(keyInput);
  };

  const handleSavePrompt = () => {
    setSystemPrompt(promptInput);
  };

  const handleResetPrompt = () => {
    setPromptInput(DEFAULT_SYSTEM_PROMPT);
    setSystemPrompt(DEFAULT_SYSTEM_PROMPT);
  };

  return (
    <div className={styles.settingsPanel}>
      <div className={styles.settingsHeader}>
        <h3 className={styles.settingsTitle}>Settings</h3>
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Close settings"
        >
          <CrossIcon width="0.85em" height="0.85em" aria-hidden />
          <span>Close</span>
        </button>
      </div>

      <div className={styles.settingsSection}>
        <ApiKeyEntryField
          label="OpenAI API Key"
          apiKey={openAiApiKey}
          placeholder="Enter OpenAI API key"
          disabled={waitingForReply}
          onSave={verifyAndSaveOpenAiKey}
          onClear={() => setOpenAiApiKey(null)}
        />

        <ApiKeyEntryField
          label="Claude API Key"
          apiKey={claudeApiKey}
          placeholder="Enter Claude API key"
          disabled={waitingForReply}
          onSave={verifyAndSaveClaudeKey}
          onClear={() => setClaudeApiKey(null)}
          style={{ marginTop: "0.25rem" }}
        />

        <div className={styles.settingsNote}>
          Your API key is stored locally and never shared.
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
