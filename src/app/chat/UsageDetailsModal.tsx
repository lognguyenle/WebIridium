import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AVAILABLE_MODELS, PROVIDERS, getModelProvider } from "@/globals/chat";
import InfoIcon from "@/assets/icons/InfoIcon.svg?react";
import CrossIcon from "@/assets/icons/CrossIcon.svg?react";
import { Tooltip } from "@/components/Tooltip";
import panelStyles from "../ChatPanel.module.css";
import styles from "./ChatInputOptions.module.css";
import type { SessionUsage, TokenTotals } from "./sessionUsage";

/** "Claude Sonnet 5.5 ($$$)" → "Claude Sonnet 5.5"; unknown ids as-is. */
const modelLabel = (modelId: string): string => {
  const name = AVAILABLE_MODELS.find((m) => m.id === modelId)?.name;
  return name ? name.replace(/\s*\(\$+\)\s*$/, "") : modelId;
};

const providerLabel = (modelId: string): string =>
  PROVIDERS.find((p) => p.id === getModelProvider(modelId))?.label ?? "";

const n = (value: number) => value.toLocaleString();

export interface UsageDetailsModalProps {
  usage: SessionUsage;
  onClose: () => void;
}

/** Token usage for the conversation, broken down by model. */
export const UsageDetailsModal = ({
  usage,
  onClose,
}: UsageDetailsModalProps) => {
  const closeRef = useRef<HTMLButtonElement>(null);

  // Focus the dialog, and give focus back to where it was when it closes
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previous?.focus?.();
    };
  }, [onClose]);

  const showReasoning = usage.reasoningTokens > 0;
  const row = (t: TokenTotals) => (
    <>
      <td>{n(t.requests)}</td>
      <td>{n(t.inputTokens)}</td>
      <td>{n(t.cachedTokens)}</td>
      <td>{n(t.outputTokens)}</td>
      {showReasoning && <td>{n(t.reasoningTokens)}</td>}
      <td>{n(t.inputTokens + t.outputTokens)}</td>
    </>
  );

  return createPortal(
    <div
      className={panelStyles.infoModalOverlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="usage-details-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={panelStyles.infoModalDialog}>
        <div className={panelStyles.infoModalHeader}>
          <div className={panelStyles.infoModalTitle}>
            <InfoIcon width="1.1em" height="1.1em" aria-hidden />
            <span id="usage-details-title">Token usage</span>
          </div>
          <Tooltip text="Close">
            <button
              ref={closeRef}
              type="button"
              className={panelStyles.infoModalCloseBtn}
              onClick={onClose}
              aria-label="Close token usage dialog"
            >
              <CrossIcon width="0.85em" height="0.85em" aria-hidden />
            </button>
          </Tooltip>
        </div>

        <div className={panelStyles.infoModalBody}>
          <p className={styles.modalLead}>
            <strong>{n(usage.contextTokens ?? 0)}</strong> tokens in context,
            from {n(usage.requests)} model{" "}
            {usage.requests === 1 ? "request" : "requests"} across{" "}
            {n(usage.replies)} {usage.replies === 1 ? "reply" : "replies"}.
          </p>

          {usage.byModel.length === 0 ? (
            <p className={styles.note}>No usage yet in this conversation.</p>
          ) : (
            <div className={styles.tableScroll}>
              <table className={styles.usageTable}>
                <caption>Tokens by model</caption>
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Requests</th>
                    <th scope="col">Input</th>
                    <th scope="col">From cache</th>
                    <th scope="col">Output</th>
                    {showReasoning && <th scope="col">Reasoning</th>}
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.byModel.map((m) => (
                    <tr key={m.model}>
                      <th scope="row">
                        {modelLabel(m.model)}
                        <span className={styles.providerTag}>
                          {providerLabel(m.model)}
                        </span>
                      </th>
                      {row(m)}
                    </tr>
                  ))}
                </tbody>
                {usage.byModel.length > 1 && (
                  <tfoot>
                    <tr>
                      <th scope="row">All models</th>
                      {row(usage)}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}

          <p className={styles.note}>
            Input counts everything sent to the model on each request, including
            the parts read from cache. Output includes reasoning. Tokens in
            context is the size of the latest request plus its reply, roughly
            what the next message starts from.
          </p>
        </div>

        <div className={panelStyles.infoModalFooter}>
          <button
            type="button"
            className={panelStyles.infoModalDismissBtn}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default UsageDetailsModal;
