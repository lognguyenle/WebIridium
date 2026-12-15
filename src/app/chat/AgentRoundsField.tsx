import { useEffect, useId, useState } from "react";
import {
  parseAgentRounds,
  DEFAULT_AGENT_ROUNDS,
  MIN_AGENT_ROUNDS,
  MAX_AGENT_ROUNDS,
} from "@/globals/chat";
import { Tooltip } from "@/components/Tooltip";
import InfoIcon from "@/assets/icons/InfoIcon.svg?react";
import styles from "../ChatPanel.module.css";

const ROUNDS_HELP = `Each round is one request to the model. The agent keeps going while the model asks for tools, and stops after this many rounds. Allowed range: ${MIN_AGENT_ROUNDS}–${MAX_AGENT_ROUNDS}, or no limit. More rounds allow longer multi-step tasks but can cost more; with no limit, press Stop to end a reply early.`;

export interface AgentRoundsFieldProps {
  /** Saved limit; null = no limit. */
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
}

/** "Max rounds per reply" input with Save / Reset. */
export const AgentRoundsField = ({
  value,
  onChange,
  disabled = false,
}: AgentRoundsFieldProps) => {
  const id = useId();
  const unlimited = value === null;
  const savedInput = unlimited ? "" : String(value);
  const [input, setInput] = useState(savedInput);
  const [error, setError] = useState<string | null>(null);

  // Sync local state when the saved value changes (e.g. reset)
  useEffect(() => {
    setInput(savedInput);
  }, [savedInput]);

  const handleSave = () => {
    const parsed = parseAgentRounds(input);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    setError(null);
    onChange(parsed.value);
  };

  const handleReset = () => {
    setError(null);
    onChange(DEFAULT_AGENT_ROUNDS);
    setInput(String(DEFAULT_AGENT_ROUNDS));
  };

  const handleUnlimitedChange = (checked: boolean) => {
    setError(null);
    if (checked) {
      onChange(null);
      return;
    }
    // Back to a number: keep what was typed if valid, else the default
    const parsed = parseAgentRounds(input);
    onChange("value" in parsed ? parsed.value : DEFAULT_AGENT_ROUNDS);
  };

  return (
    <div className={styles.settingsField}>
      <div className={styles.settingsLabelRow}>
        <label className={styles.settingsLabel} htmlFor={id}>
          Max Rounds per Reply
        </label>
        <Tooltip
          text={ROUNDS_HELP}
          side="top"
          className={styles.settingsHelpTooltip}
        >
          <button
            type="button"
            className={styles.settingsHelpButton}
            aria-label="About max rounds"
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
        placeholder={unlimited ? "Unlimited" : undefined}
        disabled={disabled || unlimited}
        aria-invalid={error !== null}
      />
      <label className={styles.checkboxLabel}>
        <input
          type="checkbox"
          checked={unlimited}
          onChange={(e) => handleUnlimitedChange(e.target.checked)}
          disabled={disabled}
        />
        No limit (runs until the model stops or you press Stop)
      </label>
      {error && (
        <div className={styles.settingsError} role="alert">
          {error}
        </div>
      )}
      <div className={styles.settingsActions}>
        <button
          className={styles.secondaryButton}
          onClick={handleReset}
          disabled={disabled || value === DEFAULT_AGENT_ROUNDS}
          aria-label="Reset max rounds to default"
        >
          Reset to Default
        </button>
        <button
          className={styles.primaryButton}
          onClick={handleSave}
          disabled={disabled || unlimited || input.trim() === savedInput}
          aria-label="Save max rounds"
        >
          Save
        </button>
      </div>
    </div>
  );
};

export default AgentRoundsField;
