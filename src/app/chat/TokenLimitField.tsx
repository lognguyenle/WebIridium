import { useEffect, useId, useState } from "react";
import {
  parseMaxOutputTokens,
  MIN_MAX_OUTPUT_TOKENS,
  MAX_MAX_OUTPUT_TOKENS,
} from "@/globals/chat";
import { Tooltip } from "@/components/Tooltip";
import InfoIcon from "@/assets/icons/InfoIcon.svg?react";
import styles from "../ChatPanel.module.css";

const TOKEN_LIMIT_HELP = `Leave empty to use the default. Allowed range: ${MIN_MAX_OUTPUT_TOKENS.toLocaleString()}–${MAX_MAX_OUTPUT_TOKENS.toLocaleString()}. Higher limits allow larger model rewrites but can cost more, and reasoning models count hidden reasoning toward the limit. Values above a model's own maximum are rejected by the provider.`;

export interface TokenLimitFieldProps {
  /** Provider name shown in the label, e.g. "Claude". */
  providerLabel: string;
  /** Saved limit, or null when using the default. */
  value: number | null;
  /** The adapter default used when value is null. */
  defaultValue: number;
  onChange: (value: number | null) => void;
  disabled?: boolean;
}

/**
 * One provider's "max output tokens" input with Save / Reset.
 * Empty input means "use the provider default".
 */
export const TokenLimitField = ({
  providerLabel,
  value,
  defaultValue,
  onChange,
  disabled = false,
}: TokenLimitFieldProps) => {
  const id = useId();
  const savedInput = value === null ? "" : String(value);
  const [input, setInput] = useState(savedInput);
  const [error, setError] = useState<string | null>(null);

  // Sync local state when the saved value changes (e.g. reset)
  useEffect(() => {
    setInput(savedInput);
  }, [savedInput]);

  const handleSave = () => {
    const parsed = parseMaxOutputTokens(input);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    setError(null);
    onChange(parsed.value);
  };

  const handleReset = () => {
    setError(null);
    setInput("");
    onChange(null);
  };

  return (
    <div className={styles.settingsField}>
      <div className={styles.settingsLabelRow}>
        <label className={styles.settingsLabel} htmlFor={id}>
          Max Output Tokens per Response
        </label>
        <Tooltip
          text={TOKEN_LIMIT_HELP}
          side="top"
          className={styles.settingsHelpTooltip}
        >
          <button
            type="button"
            className={styles.settingsHelpButton}
            aria-label="About max output tokens"
          >
            <InfoIcon width="0.95em" height="0.95em" aria-hidden />
          </button>
        </Tooltip>
      </div>
      <input
        id={id}
        className={styles.settingsInput}
        type="text"
        inputMode="numeric"
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSave();
        }}
        placeholder={`Default (${defaultValue.toLocaleString()})`}
        disabled={disabled}
        aria-invalid={error !== null}
      />
      {error && (
        <div className={styles.settingsError} role="alert">
          {error}
        </div>
      )}
      <div className={styles.settingsActions}>
        <button
          className={styles.secondaryButton}
          onClick={handleReset}
          disabled={disabled || value === null}
          aria-label={`Reset ${providerLabel} token limit to default`}
        >
          Reset to Default
        </button>
        <button
          className={styles.primaryButton}
          onClick={handleSave}
          disabled={disabled || input.trim() === savedInput}
          aria-label={`Save ${providerLabel} token limit`}
        >
          Save Limit
        </button>
      </div>
    </div>
  );
};

export default TokenLimitField;
