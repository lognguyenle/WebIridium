import { useState } from "react";
import CheckIcon from "@/assets/icons/CheckIcon.svg?react";
import styles from "../ChatPanel.module.css";

/** Shown in the field while a key is saved. */
const SAVED_KEY_MASK = "••••••••••••••••";

export interface ApiKeyEntryFieldProps {
  label: string;
  apiKey: string | null;
  placeholder: string;
  disabled: boolean;
  onSave: (key: string) => Promise<void>;
  onClear: () => void;
  style?: React.CSSProperties;
}

export const ApiKeyEntryField = ({
  label,
  apiKey,
  placeholder,
  disabled,
  onSave,
  onClear,
  style,
}: ApiKeyEntryFieldProps) => {
  const [input, setInput] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    if (!input) return;
    setIsVerifying(true);
    setError(null);
    try {
      await onSave(input);
      setInput("");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : `Failed to verify ${label}`,
      );
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className={styles.settingsField} style={style}>
      <div className={styles.settingsLabel}>{label}</div>
      <div className={styles.apiKeyRow}>
        {/* A saved key is never put back in the field: it only shows
            placeholder dots until the key is cleared. */}
        <input
          type="password"
          className={styles.apiKeyInput}
          placeholder={apiKey ? SAVED_KEY_MASK : placeholder}
          value={apiKey ? "" : input}
          onChange={(e) => setInput(e.target.value)}
          aria-label={label}
          disabled={Boolean(apiKey)}
        />
        {!apiKey && (
          <button
            className={styles.apiKeyButton}
            onClick={handleSave}
            disabled={!input || isVerifying || disabled}
          >
            {isVerifying ? "Verifying..." : "Save"}
          </button>
        )}
      </div>
      {apiKey && (
        <div className={styles.fieldFooter}>
          <div className={styles.keyActive}>
            <CheckIcon width="1em" height="1em" />
            <span>{label} is set</span>
          </div>
          <button
            className={styles.clearKeyButton}
            onClick={onClear}
            disabled={disabled}
          >
            Clear Key
          </button>
        </div>
      )}
      {!apiKey && error && (
        <div className={styles.verificationError}>Error: {error}</div>
      )}
    </div>
  );
};

export default ApiKeyEntryField;
