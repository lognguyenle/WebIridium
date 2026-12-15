import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AVAILABLE_MODELS, type ProviderId } from "@/globals/chat";
import { PROVIDER_META } from "./providerMeta";
import InfoIcon from "@/assets/icons/InfoIcon.svg?react";
import CrossIcon from "@/assets/icons/CrossIcon.svg?react";
import { Tooltip } from "@/components/Tooltip";
import ChevronDownIcon from "@/assets/icons/ChevronDownIcon.svg?react";
import styles from "../ChatPanel.module.css";
import { formatMessageDate, type Message } from "./types";

export interface MessageInfoModalProps {
  message: Message;
  fallbackModelId: string;
  provider: ProviderId;
  showDebugDetails: boolean;
  onClose: () => void;
}

export const MessageInfoModal = ({
  message,
  fallbackModelId,
  provider: activeProvider,
  showDebugDetails,
  onClose,
}: MessageInfoModalProps) => {
  const [isDebugExpanded, setIsDebugExpanded] = useState(showDebugDetails);
  const [copiedInfoSnippet, setCopiedInfoSnippet] = useState<string | null>(
    null,
  );
  const infoSnippetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(() => {
    return () => {
      if (infoSnippetTimeoutRef.current) {
        clearTimeout(infoSnippetTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const handleCopySnippet = (snippetKey: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedInfoSnippet(snippetKey);
    if (infoSnippetTimeoutRef.current) {
      clearTimeout(infoSnippetTimeoutRef.current);
    }
    infoSnippetTimeoutRef.current = setTimeout(() => {
      setCopiedInfoSnippet((curr) => (curr === snippetKey ? null : curr));
    }, 2000);
  };

  if (typeof document === "undefined") return null;

  const modelId = message.debugInfo?.model || fallbackModelId;
  const modelConfig = AVAILABLE_MODELS.find((m) => m.id === modelId);
  const modelDisplayName = modelConfig?.name || modelId;
  // debugInfo can come from an imported (untrusted) file, so only accept a
  // provider we know about
  const recordedProvider = message.debugInfo?.provider;
  const provider: ProviderId =
    recordedProvider && Object.hasOwn(PROVIDER_META, recordedProvider)
      ? recordedProvider
      : modelConfig?.provider || activeProvider;
  const providerName = PROVIDER_META[provider].companyName;
  const timestamp =
    message.timestamp ||
    message.debugInfo?.timestamp ||
    (Number(message.id) > 1000000000 ? Number(message.id) : undefined);
  const dateSentStr = formatMessageDate(timestamp);
  const usage = message.debugInfo?.usage;
  const durationMs = message.debugInfo?.durationMs;

  return createPortal(
    <div
      className={styles.infoModalOverlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="message-info-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={styles.infoModalDialog}>
        <div className={styles.infoModalHeader}>
          <div className={styles.infoModalTitle}>
            <InfoIcon width="1.1em" height="1.1em" aria-hidden />
            <span id="message-info-title">Message Information</span>
          </div>
          <Tooltip text="Close">
            <button
              type="button"
              className={styles.infoModalCloseBtn}
              onClick={onClose}
              aria-label="Close message information dialog"
            >
              <CrossIcon width="0.85em" height="0.85em" aria-hidden />
            </button>
          </Tooltip>
        </div>

        <div className={styles.infoModalBody}>
          <div className={styles.infoMetaGrid}>
            <div className={styles.infoMetaCard}>
              <div className={styles.infoMetaLabel}>Model Used</div>
              <div className={styles.infoMetaValue}>
                <span>{modelDisplayName}</span>
                {modelId !== modelDisplayName && (
                  <span className={styles.infoSubtext}> ({modelId})</span>
                )}
                <span className={styles.debugBadge}>{providerName}</span>
              </div>
            </div>

            <div className={styles.infoMetaCard}>
              <div className={styles.infoMetaLabel}>Date Sent</div>
              <div className={styles.infoMetaValue}>
                <span>{dateSentStr}</span>
              </div>
            </div>

            {durationMs !== undefined && (
              <div className={styles.infoMetaCard}>
                <div className={styles.infoMetaLabel}>Duration / Latency</div>
                <div className={styles.infoMetaValue}>
                  <span>{(durationMs / 1000).toFixed(2)}s</span>
                </div>
              </div>
            )}

            {message.debugInfo && (
              <div className={styles.infoMetaCard}>
                <div className={styles.infoMetaLabel}>Execution Rounds</div>
                <div className={styles.infoMetaValue}>
                  <span>
                    {message.debugInfo.totalTurns}{" "}
                    {message.debugInfo.totalTurns === 1 ? "round" : "rounds"},{" "}
                    {message.debugInfo.totalSteps}{" "}
                    {message.debugInfo.totalSteps === 1 ? "action" : "actions"}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className={styles.tokenUsageSection}>
            <div className={styles.tokenUsageTitle}>Token Usage</div>
            {usage ? (
              <div className={styles.tokenGrid}>
                <div className={styles.tokenCard}>
                  <div className={styles.tokenCardValue}>
                    {usage.promptTokens.toLocaleString()}
                  </div>
                  <div className={styles.tokenCardLabel}>Prompt Tokens</div>
                </div>
                <div className={styles.tokenCard}>
                  <div className={styles.tokenCardValue}>
                    {usage.completionTokens.toLocaleString()}
                  </div>
                  <div className={styles.tokenCardLabel}>Completion Tokens</div>
                </div>
                <div className={styles.tokenCard}>
                  <div className={styles.tokenCardValue}>
                    {usage.totalTokens.toLocaleString()}
                  </div>
                  <div className={styles.tokenCardLabel}>Total Tokens</div>
                </div>
                {usage.cachedTokens !== undefined && usage.cachedTokens > 0 && (
                  <div className={styles.tokenCard}>
                    <div className={styles.tokenCardValue}>
                      {usage.cachedTokens.toLocaleString()}
                    </div>
                    <div className={styles.tokenCardLabel}>Cached Tokens</div>
                  </div>
                )}
                {usage.reasoningTokens !== undefined &&
                  usage.reasoningTokens > 0 && (
                    <div className={styles.tokenCard}>
                      <div className={styles.tokenCardValue}>
                        {usage.reasoningTokens.toLocaleString()}
                      </div>
                      <div className={styles.tokenCardLabel}>
                        Reasoning Tokens
                      </div>
                    </div>
                  )}
              </div>
            ) : (
              <div className={styles.tokenNotReported}>
                Token metrics were not reported by the model provider for this
                response.
              </div>
            )}
          </div>

          <details
            className={styles.modalDebugDropdown}
            open={isDebugExpanded}
            onToggle={(e) => setIsDebugExpanded(e.currentTarget.open)}
          >
            <summary className={styles.modalDebugSummary}>
              <div className={styles.modalDebugSummaryLeft}>
                <ChevronDownIcon
                  className={styles.modalDebugChevron}
                  width="0.9em"
                  height="0.9em"
                  aria-hidden
                />
                <span className={styles.debugSummaryTitle}>
                  Debug & Execution Details
                </span>
              </div>
              {message.debugInfo?.turns && (
                <span className={styles.debugBadge}>
                  {message.debugInfo.turns.length}{" "}
                  {message.debugInfo.turns.length === 1 ? "round" : "rounds"}
                </span>
              )}
            </summary>

            <div className={styles.modalDebugContent}>
              {message.debugInfo ? (
                <>
                  <details className={styles.debugSubDetails} open>
                    <summary className={styles.debugSubSummary}>
                      <span>Assembled System Prompt & Context</span>
                      <button
                        type="button"
                        className={styles.debugCopyBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopySnippet(
                            "prompt",
                            message.debugInfo!.systemPrompt,
                          );
                        }}
                      >
                        {copiedInfoSnippet === "prompt"
                          ? "Copied"
                          : "Copy Prompt"}
                      </button>
                    </summary>
                    <pre className={styles.debugCodeBlock}>
                      {message.debugInfo.systemPrompt}
                    </pre>
                  </details>

                  {message.debugInfo.turns &&
                    message.debugInfo.turns.length > 0 && (
                      <details className={styles.debugSubDetails} open>
                        <summary className={styles.debugSubSummary}>
                          <span>
                            Multi-Turn Execution Log (
                            {message.debugInfo.turns.length} rounds)
                          </span>
                        </summary>
                        <div className={styles.turnList}>
                          {message.debugInfo.turns.map((turn) => (
                            <div key={turn.turn} className={styles.turnCard}>
                              <div className={styles.turnHeader}>
                                <span className={styles.stepBadge}>
                                  Round {turn.turn}
                                </span>
                                {turn.durationMs !== undefined && (
                                  <span className={styles.debugBadge}>
                                    {(turn.durationMs / 1000).toFixed(2)}s
                                  </span>
                                )}
                                {turn.usage && (
                                  <span className={styles.debugBadge}>
                                    {turn.usage.totalTokens.toLocaleString()}{" "}
                                    tokens
                                  </span>
                                )}
                                <span className={styles.turnSummaryText}>
                                  {turn.modelResponse.toolCalls.length > 0
                                    ? `${turn.modelResponse.toolCalls.length} tool call(s) requested`
                                    : "Direct text response"}
                                </span>
                              </div>
                              {turn.modelResponse.text && (
                                <div className={styles.turnSection}>
                                  <div className={styles.turnSectionLabel}>
                                    Model Output:
                                  </div>
                                  <div className={styles.turnSectionText}>
                                    {turn.modelResponse.text}
                                  </div>
                                </div>
                              )}
                              {turn.modelResponse.toolCalls.length > 0 && (
                                <div className={styles.turnSection}>
                                  <div className={styles.turnSectionLabel}>
                                    Requested Tool Invocations:
                                  </div>
                                  {turn.modelResponse.toolCalls.map((call) => (
                                    <div
                                      key={call.id}
                                      className={styles.toolCallItem}
                                    >
                                      <div className={styles.toolCallName}>
                                        <code>{call.name}</code>{" "}
                                        <span className={styles.toolCallId}>
                                          ({call.id})
                                        </span>
                                      </div>
                                      <pre className={styles.debugCodeBlock}>
                                        {JSON.stringify(
                                          call.arguments,
                                          null,
                                          2,
                                        )}
                                      </pre>
                                    </div>
                                  ))}
                                </div>
                              )}
                              {turn.toolExecutions &&
                                turn.toolExecutions.length > 0 && (
                                  <div className={styles.turnSection}>
                                    <div className={styles.turnSectionLabel}>
                                      Tool Execution Observations:
                                    </div>
                                    {turn.toolExecutions.map((exec) => (
                                      <div
                                        key={exec.id}
                                        className={styles.toolExecItem}
                                      >
                                        <div className={styles.toolExecHeader}>
                                          <code>{exec.name}</code>{" "}
                                          <span
                                            className={
                                              exec.result.success !== false
                                                ? styles.toolSuccess
                                                : styles.toolFailure
                                            }
                                          >
                                            {exec.result.success !== false
                                              ? "✓ Success"
                                              : "✕ Failed"}
                                          </span>
                                        </div>
                                        {exec.description && (
                                          <div className={styles.toolExecDesc}>
                                            {exec.description}
                                          </div>
                                        )}
                                        <div className={styles.toolExecMessage}>
                                          {exec.result.message}
                                        </div>
                                        {exec.result.data !== undefined && (
                                          <pre
                                            className={styles.debugCodeBlock}
                                          >
                                            {JSON.stringify(
                                              exec.result.data,
                                              null,
                                              2,
                                            )}
                                          </pre>
                                        )}
                                        {exec.result.error && (
                                          <div className={styles.toolExecError}>
                                            {exec.result.error}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                  {message.debugInfo.initialMessages &&
                    message.debugInfo.initialMessages.length > 0 && (
                      <details className={styles.debugSubDetails}>
                        <summary className={styles.debugSubSummary}>
                          <span>
                            Initial Conversation Input (
                            {message.debugInfo.initialMessages.length} messages)
                          </span>
                        </summary>
                        <pre className={styles.debugCodeBlock}>
                          {JSON.stringify(
                            message.debugInfo.initialMessages,
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                    )}

                  <details className={styles.debugSubDetails}>
                    <summary className={styles.debugSubSummary}>
                      <span>Raw Diagnostics JSON</span>
                      <button
                        type="button"
                        className={styles.debugCopyBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopySnippet(
                            "json",
                            JSON.stringify(message.debugInfo, null, 2),
                          );
                        }}
                      >
                        {copiedInfoSnippet === "json" ? "Copied" : "Copy JSON"}
                      </button>
                    </summary>
                    <pre className={styles.debugCodeBlock}>
                      {JSON.stringify(message.debugInfo, null, 2)}
                    </pre>
                  </details>
                </>
              ) : (
                <div className={styles.emptyDebugState}>
                  Standard assistant response. Detailed execution logs are
                  recorded during multi-turn simulation actions.
                </div>
              )}
            </div>
          </details>
        </div>

        <div className={styles.infoModalFooter}>
          <button
            type="button"
            className={styles.infoModalDismissBtn}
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

export default MessageInfoModal;
