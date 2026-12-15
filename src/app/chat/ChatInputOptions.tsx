import { useCallback, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Popover } from "radix-ui";
import { DEFAULT_AGENT_ROUNDS } from "@/globals/chat";
import { Tooltip } from "@/components/Tooltip";
import ChevronDownIcon from "@/assets/icons/ChevronDownIcon.svg?react";
import CheckIcon from "@/assets/icons/CheckIcon.svg?react";
import styles from "./ChatInputOptions.module.css";
import type { SessionUsage } from "./sessionUsage";
import UsageDetailsModal from "./UsageDetailsModal";

/** Round limits offered in the menu; any value can be set in Settings. */
const ROUND_PRESETS = [5, 10, 20, 30, 50];

interface OptionMenuProps {
  /** What the control is, e.g. "Max Rounds per Reply". Also its tooltip,
   *  like the other tooltips in the app. */
  label: string;
  /** Current value shown on the trigger. */
  value: string;
  /** Hide the dropdown arrow, for triggers that read as a counter. */
  hideChevron?: boolean;
  title: string;
  disabled?: boolean;
  children: (close: () => void) => ReactNode;
}

/** A small trigger under the message box that opens a popup above it. */
const OptionMenu = ({
  label,
  value,
  hideChevron = false,
  title,
  disabled = false,
  children,
}: OptionMenuProps) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tooltip text={label}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className={styles.trigger}
            // The name starts with what the control is and includes the
            // visible value, so speech input ("click 10 rounds") also works
            aria-label={`${label}: ${value}`}
            disabled={disabled}
          >
            <span className={styles.triggerValue}>{value}</span>
            {!hideChevron && (
              <ChevronDownIcon
                className={styles.chevron}
                width="0.85em"
                height="0.85em"
                aria-hidden
              />
            )}
          </button>
        </Popover.Trigger>
      </Tooltip>
      <Popover.Portal>
        <Popover.Content
          className={styles.content}
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          aria-label={title}
        >
          <div className={styles.title}>{title}</div>
          {children(() => setOpen(false))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};

interface ChoiceProps {
  selected: boolean;
  onSelect: () => void;
  label: ReactNode;
  description?: string;
}

const Choice = ({ selected, onSelect, label, description }: ChoiceProps) => (
  <button
    type="button"
    role="option"
    aria-selected={selected}
    className={clsx(styles.option, selected && styles.optionSelected)}
    onClick={onSelect}
  >
    <span className={styles.check} aria-hidden>
      {selected && <CheckIcon width="0.85em" height="0.85em" />}
    </span>
    <span className={styles.optionText}>
      <span className={styles.optionLabel}>{label}</span>
      {description && (
        <span className={styles.optionDescription}>{description}</span>
      )}
    </span>
  </button>
);

const roundsText = (n: number | null) =>
  n === null ? "Unlimited rounds" : `${n} ${n === 1 ? "round" : "rounds"}`;

export interface ChatInputOptionsProps {
  /** null = no limit. */
  maxRounds: number | null;
  onMaxRoundsChange: (value: number | null) => void;
  confirmToolActions: boolean;
  onConfirmToolActionsChange: (value: boolean) => void;
  usage: SessionUsage;
  disabled?: boolean;
}

/** Round limit, permissions and token usage, under the message box. */
export const ChatInputOptions = ({
  maxRounds,
  onMaxRoundsChange,
  confirmToolActions,
  onConfirmToolActionsChange,
  usage,
  disabled = false,
}: ChatInputOptionsProps) => {
  const [showUsageDetails, setShowUsageDetails] = useState(false);
  const closeUsageDetails = useCallback(() => setShowUsageDetails(false), []);

  // A custom value from Settings is listed too, so it shows as selected
  const roundChoices =
    maxRounds === null || ROUND_PRESETS.includes(maxRounds)
      ? ROUND_PRESETS
      : [...ROUND_PRESETS, maxRounds].sort((a, b) => a - b);

  return (
    <div className={styles.row}>
      <OptionMenu
        label="Max Rounds per Reply"
        value={roundsText(maxRounds)}
        title="Max Rounds per Reply"
        disabled={disabled}
      >
        {(close) => (
          <>
            <div role="listbox" aria-label="Max Rounds per Reply">
              {roundChoices.map((n) => (
                <Choice
                  key={n}
                  selected={n === maxRounds}
                  onSelect={() => {
                    onMaxRoundsChange(n);
                    close();
                  }}
                  label={
                    n === DEFAULT_AGENT_ROUNDS
                      ? `${roundsText(n)} (default)`
                      : roundsText(n)
                  }
                />
              ))}
              <Choice
                selected={maxRounds === null}
                onSelect={() => {
                  onMaxRoundsChange(null);
                  close();
                }}
                label="Unlimited"
                description="Runs until the model stops calling tools or you press Stop."
              />
            </div>
            <p className={styles.note}>
              Each round is one request to the model. Set any value from 1 to 50
              in Settings.
            </p>
          </>
        )}
      </OptionMenu>

      <OptionMenu
        label="Permissions"
        value={confirmToolActions ? "Ask before changes" : "Run without asking"}
        title="Permissions"
        disabled={disabled}
      >
        {(close) => (
          <div role="listbox" aria-label="Permissions">
            <Choice
              selected={confirmToolActions}
              onSelect={() => {
                onConfirmToolActionsChange(true);
                close();
              }}
              label="Ask before changes"
              description="You review each change to the project before it runs. Reading results never asks."
            />
            <Choice
              selected={!confirmToolActions}
              onSelect={() => {
                onConfirmToolActionsChange(false);
                close();
              }}
              label="Run without asking"
              description="Changes run right away. You can still revert them from the actions list."
            />
          </div>
        )}
      </OptionMenu>

      <OptionMenu
        label="Context and Token Usage"
        hideChevron
        value={`${(usage.contextTokens ?? 0).toLocaleString()} ${
          usage.contextTokens === 1 ? "token" : "tokens"
        } in context`}
        title="Context and Token Usage"
      >
        {(close) =>
          usage.replies === 0 ? (
            <p className={styles.note}>No usage yet in this conversation.</p>
          ) : (
            <>
              <dl className={styles.stats}>
                <dt>Context in use</dt>
                <dd>{(usage.contextTokens ?? 0).toLocaleString()}</dd>
                <dt>Input tokens</dt>
                <dd>{usage.inputTokens.toLocaleString()}</dd>
                {usage.cachedTokens > 0 && (
                  <>
                    <dt className={styles.sub}>From cache</dt>
                    <dd>{usage.cachedTokens.toLocaleString()}</dd>
                  </>
                )}
                <dt>Output tokens</dt>
                <dd>{usage.outputTokens.toLocaleString()}</dd>
                {usage.reasoningTokens > 0 && (
                  <>
                    <dt className={styles.sub}>Reasoning</dt>
                    <dd>{usage.reasoningTokens.toLocaleString()}</dd>
                  </>
                )}
                <dt>Model requests</dt>
                <dd>{usage.requests.toLocaleString()}</dd>
                <dt>Replies</dt>
                <dd>{usage.replies.toLocaleString()}</dd>
              </dl>
              <p className={styles.note}>
                Context in use is the size of the latest request plus its reply,
                roughly what the next message starts from. Totals cover this
                conversation.
              </p>
              <button
                type="button"
                className={styles.moreInfo}
                onClick={() => {
                  close();
                  setShowUsageDetails(true);
                }}
              >
                More info: usage by model
              </button>
            </>
          )
        }
      </OptionMenu>
      {showUsageDetails && (
        <UsageDetailsModal usage={usage} onClose={closeUsageDetails} />
      )}
    </div>
  );
};

export default ChatInputOptions;
