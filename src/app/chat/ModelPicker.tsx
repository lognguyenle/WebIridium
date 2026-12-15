import { useState } from "react";
import clsx from "clsx";
import { Popover } from "radix-ui";
import {
  AVAILABLE_MODELS,
  PROVIDERS,
  getModelProvider,
  type ProviderId,
} from "@/globals/chat";
import ChevronDownIcon from "@/assets/icons/ChevronDownIcon.svg?react";
import CheckIcon from "@/assets/icons/CheckIcon.svg?react";
import { Tooltip } from "@/components/Tooltip";
import styles from "./ModelPicker.module.css";

/** Splits "GPT-5.5 ($$$)" into a display name and its cost tag. */
const splitModelName = (
  name: string,
): { label: string; cost: string | null } => {
  const match = /^(.*?)\s*\((\$+)\)\s*$/.exec(name);
  return match
    ? { label: match[1], cost: match[2] }
    : { label: name, cost: null };
};

export interface ModelPickerProps {
  model: string;
  onChange: (modelId: string) => void;
  /** Which providers have an API key saved. */
  hasKey: Record<ProviderId, boolean>;
  disabled?: boolean;
}

export const ModelPicker = ({
  model,
  onChange,
  hasKey,
  disabled = false,
}: ModelPickerProps) => {
  const [open, setOpen] = useState(false);
  const activeModel = AVAILABLE_MODELS.find((m) => m.id === model);
  const activeProvider: ProviderId = getModelProvider(model);

  // The active model's provider starts expanded each time the popup opens
  const [expanded, setExpanded] = useState<Set<ProviderId>>(
    () => new Set([activeProvider]),
  );

  const handleOpenChange = (next: boolean) => {
    if (next) setExpanded(new Set([activeProvider]));
    setOpen(next);
  };

  const toggleProvider = (id: ProviderId) => {
    setExpanded((prev) => {
      const nextSet = new Set(prev);
      if (nextSet.has(id)) nextSet.delete(id);
      else nextSet.add(id);
      return nextSet;
    });
  };

  const selectModel = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const trigger = activeModel
    ? splitModelName(activeModel.name)
    : { label: model, cost: null };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Tooltip text="Select Model">
        <Popover.Trigger asChild>
          <button
            type="button"
            className={styles.trigger}
            aria-label="Select Model"
            disabled={disabled}
          >
            <span className={styles.triggerLabel}>{trigger.label}</span>
            {trigger.cost && (
              <span className={styles.cost} aria-label="relative cost">
                {trigger.cost}
              </span>
            )}
            <ChevronDownIcon
              className={styles.chevron}
              width="0.85em"
              height="0.85em"
              aria-hidden
            />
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
          aria-label="Choose a model"
        >
          <div className={styles.title}>Model</div>
          {PROVIDERS.map((provider) => {
            const models = AVAILABLE_MODELS.filter(
              (m) => m.provider === provider.id,
            );
            const isExpanded = expanded.has(provider.id);
            const groupId = `model-picker-group-${provider.id}`;
            return (
              <div key={provider.id} className={styles.group}>
                <button
                  type="button"
                  className={styles.providerRow}
                  aria-expanded={isExpanded}
                  aria-controls={groupId}
                  onClick={() => toggleProvider(provider.id)}
                >
                  <ChevronDownIcon
                    className={clsx(
                      styles.providerChevron,
                      !isExpanded && styles.providerChevronCollapsed,
                    )}
                    width="0.85em"
                    height="0.85em"
                    aria-hidden
                  />
                  <span className={styles.providerName}>{provider.label}</span>
                  {!hasKey[provider.id] && (
                    <span className={styles.noKey}>No API key</span>
                  )}
                  <span className={styles.modelCount}>{models.length}</span>
                </button>
                {isExpanded && (
                  <div
                    id={groupId}
                    role="listbox"
                    aria-label={`${provider.label} models`}
                    className={styles.modelList}
                  >
                    {models.map((m) => {
                      const { label, cost } = splitModelName(m.name);
                      const selected = m.id === model;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          className={clsx(
                            styles.modelRow,
                            selected && styles.modelRowSelected,
                          )}
                          onClick={() => selectModel(m.id)}
                        >
                          <span className={styles.check} aria-hidden>
                            {selected && (
                              <CheckIcon width="0.85em" height="0.85em" />
                            )}
                          </span>
                          <span className={styles.modelLabel}>{label}</span>
                          {cost && <span className={styles.cost}>{cost}</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};

export default ModelPicker;
