import { useState } from "react";
import CheckIcon from "@/assets/icons/CheckIcon.svg?react";
import styles from "../ChatPanel.module.css";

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
    <div style={style}>
      <div
        className={styles.settingsLabel}
        style={{ marginBottom: "var(--spacing-1)" }}
      >
        {label}
      </div>
      {apiKey ? (
        <div className={styles.keyStatus}>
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
      ) : (
        <>
          <div className={styles.apiKeyRow}>
            <input
              type="password"
              className={styles.apiKeyInput}
              placeholder={placeholder}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label={label}
            />
            <button
              className={styles.apiKeyButton}
              onClick={handleSave}
              disabled={!input || isVerifying || disabled}
            >
              {isVerifying ? "Verifying..." : "Save"}
            </button>
          </div>
          {error && (
            <div className={styles.verificationError}>Error: {error}</div>
          )}
        </>
      )}
    </div>
  );
};

export default ApiKeyEntryField;
