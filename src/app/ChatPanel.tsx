import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai";
import { activeProjectFileAtom } from "@/globals/project";
import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

import {
  chatHistoryAtom,
  activeConversationAtom,
  upsertActiveConversationAtom,
  deleteConversationAtom,
  openAiApiKeyAtom,
  claudeApiKeyAtom,
  geminiApiKeyAtom,
  geminiMaxOutputTokensAtom,
  maxAgentRoundsAtom,
  getModelProvider,
  type ProviderId,
  systemPromptAtom,
  claudeMaxOutputTokensAtom,
  openAiMaxOutputTokensAtom,
  modelAtom,
  confirmToolActionsAtom,
  showDebugDetailsAtom,
  type ChatConversation,
} from "@/globals/chat";
import styles from "./ChatPanel.module.css";
import PanelTitle from "../components/PanelTitle";
import PulseLoader from "../components/PulseLoader";
import { Tooltip } from "@/components/Tooltip";
import IconButton from "@/components/IconButton";
import ModelPicker from "./chat/ModelPicker";
import ChatInputOptions from "./chat/ChatInputOptions";
import { summarizeSessionUsage } from "./chat/sessionUsage";
import { PROVIDER_META, type ApiKeys } from "./chat/providerMeta";

import SettingsIcon from "@/assets/icons/SettingsIcon.svg?react";
import PlusIcon from "@/assets/icons/PlusIcon.svg?react";
import CheckIcon from "@/assets/icons/CheckIcon.svg?react";
import SendIcon from "@/assets/icons/SendIcon.svg?react";
import StopIcon from "@/assets/icons/StopIcon.svg?react";
import DownloadIcon from "@/assets/icons/DownloadIcon.svg?react";
import UploadIcon from "@/assets/icons/UploadIcon.svg?react";
import PencilIcon from "@/assets/icons/PencilIcon.svg?react";
import CrossIcon from "@/assets/icons/CrossIcon.svg?react";
import RobotIcon from "@/assets/icons/RobotIcon.svg?react";
import ChevronDownIcon from "@/assets/icons/ChevronDownIcon.svg?react";

import { getJotaiToolContext } from "@/features/chat/harness";

import {
  type Message,
  ChatSettings,
  ChatEntryPage,
  PastConversationCard,
  ToolActionList,
  CommittedActionsList,
  ConfirmationCard,
  CodeBlock,
  MathEquation,
  MarkdownTable,
  StatusLog,
  rehypeNumericColumns,
  MessageToolbar,
  MessageInfoModal,
  useChatScroll,
  useChatEngine,
  exportConversation,
  importConversationFromFile,
} from "./chat";

export interface ChatPanelProps {
  visible: boolean;
}

const ChatPanel = ({ visible }: ChatPanelProps) => {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const [renameInput, setRenameInput] = useState<string | null>(null);

  const [openAiApiKey, setOpenAiApiKey] = useAtom(openAiApiKeyAtom);
  const [claudeApiKey, setClaudeApiKey] = useAtom(claudeApiKeyAtom);
  const [geminiApiKey, setGeminiApiKey] = useAtom(geminiApiKeyAtom);
  const apiKeys: ApiKeys = useMemo(
    () => ({
      openai: openAiApiKey,
      anthropic: claudeApiKey,
      google: geminiApiKey,
    }),
    [openAiApiKey, claudeApiKey, geminiApiKey],
  );
  const setApiKey = useCallback(
    (provider: ProviderId, key: string | null) => {
      if (provider === "anthropic") setClaudeApiKey(key);
      else if (provider === "google") setGeminiApiKey(key);
      else setOpenAiApiKey(key);
    },
    [setClaudeApiKey, setGeminiApiKey, setOpenAiApiKey],
  );
  const [systemPrompt] = useAtom(systemPromptAtom);
  const claudeMaxOutputTokens = useAtomValue(claudeMaxOutputTokensAtom);
  const openAiMaxOutputTokens = useAtomValue(openAiMaxOutputTokensAtom);
  const geminiMaxOutputTokens = useAtomValue(geminiMaxOutputTokensAtom);
  const [maxRounds, setMaxRounds] = useAtom(maxAgentRoundsAtom);
  const maxOutputTokens = useMemo(
    () => ({
      anthropic: claudeMaxOutputTokens,
      openai: openAiMaxOutputTokens,
      google: geminiMaxOutputTokens,
    }),
    [claudeMaxOutputTokens, openAiMaxOutputTokens, geminiMaxOutputTokens],
  );
  const [model, setModel] = useAtom(modelAtom);
  const provider = getModelProvider(model);

  const [viewMode, setViewMode] = useState<"startup" | "chat">("startup");
  const [showSettings, setShowSettings] = useState(false);
  const [chatHistory] = useAtom(chatHistoryAtom);
  const [confirmToolActions, setConfirmToolActions] = useAtom(
    confirmToolActionsAtom,
  );
  const [showDebugDetails, setShowDebugDetails] = useAtom(showDebugDetailsAtom);

  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [activeInfoMessage, setActiveInfoMessage] = useState<Message | null>(
    null,
  );
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeConversation, setActiveConversation] = useAtom(
    activeConversationAtom,
  );
  const upsertActiveConversation = useSetAtom(upsertActiveConversationAtom);
  const deleteConversation = useSetAtom(deleteConversationAtom);
  const [conversationToDelete, setConversationToDelete] =
    useState<ChatConversation | null>(null);

  const store = useStore();
  const toolContext = useMemo(() => getJotaiToolContext(store), [store]);
  const currentProjectId = useAtomValue(activeProjectFileAtom);

  const hasAnyApiKey = Object.values(apiKeys).some(Boolean);

  const handleSaveConversation = useCallback(
    (newMessages: Message[]) => {
      const nonThinking = newMessages.filter(
        (m) =>
          !m.thinking &&
          (m.text || (m.committedActions && m.committedActions.length > 0)),
      );
      if (nonThinking.length === 0) return;

      const conv = nonThinking.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        timestamp: m.timestamp,
        isError: m.isError,
        statusText: m.statusText,
        statusLog: m.statusLog,
        executedTools: m.executedTools,
        committedActions: m.committedActions,
        debugInfo: m.debugInfo,
      }));

      try {
        void upsertActiveConversation({ messages: conv });
      } catch (_e) {
        void _e;
      }
    },
    [upsertActiveConversation],
  );

  const {
    messages,
    setMessages,
    waitingForReply,
    pendingConfirmation,
    revertingActionId,
    handleResolveConfirmation,
    handleRevertAction,
    handleReapplyAction,
    sendMessage,
    stopReply,
  } = useChatEngine({
    model,
    provider,
    apiKeys,
    systemPrompt,
    maxOutputTokens,
    maxRounds,
    confirmToolActions,
    toolContext,
    onSaveConversation: handleSaveConversation,
  });

  const { messagesRef, handleScroll, resetScroll, openAtBottom } =
    useChatScroll({
      messages,
      visible,
      activeConversationId: activeConversation?.id,
    });

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyMessage = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedMessageId(id);
    if (copyTimeoutRef.current) {
      clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = setTimeout(() => {
      setCopiedMessageId((current) => (current === id ? null : current));
    }, 2000);
  };

  const handleDeleteConversation = () => {
    if (!conversationToDelete) return;
    deleteConversation(conversationToDelete.id);
    if (activeConversation?.id === conversationToDelete.id) {
      setMessages([]);
      setActiveConversation(null);
      setViewMode("startup");
    }
    setConversationToDelete(null);
  };

  const handleOpenNewChatPage = () => {
    setViewMode("chat");
    setMessages([]);
    setActiveConversation(null);
    resetScroll();
    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  const handleBackToStartup = () => {
    setViewMode("startup");
    setMessages([]);
    setActiveConversation(null);
    resetScroll();
  };

  const handleSelectConversation = (conv: ChatConversation) => {
    openAtBottom();
    setViewMode("chat");
    setMessages(
      conv.messages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        timestamp:
          m.timestamp || (Number(m.id) > 1000000000 ? Number(m.id) : undefined),
        isError: m.isError,
        statusText: m.statusText,
        statusLog: m.statusLog,
        executedTools: m.executedTools,
        committedActions: m.committedActions,
        debugInfo: m.debugInfo,
      })),
    );
    setActiveConversation(conv);
  };

  const confirmRename = () => {
    const inputEl = renameInputRef.current;
    if (inputEl && activeConversation) {
      const trimmed = inputEl.value.trim();
      if (trimmed) {
        upsertActiveConversation({
          messages: activeConversation.messages,
          title: trimmed,
        });
      }
      inputEl.blur();
    }
  };

  const handleRenameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      (e.target as HTMLInputElement).blur();
    } else if (e.key === "Enter") {
      confirmRename();
    }
  };

  const handleExport = () => {
    if (activeConversation) {
      exportConversation(activeConversation);
    }
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    importConversationFromFile(
      file,
      (conv, convMessages) => {
        setActiveConversation(null);
        // Save the sanitized messages, not the raw file: the file's revert
        // data and project ids must never reach the stored history, where
        // reopening the conversation would make them actionable again.
        upsertActiveConversation({
          messages: convMessages,
          title: conv.title,
        });
        setMessages(convMessages);
      },
      (errorMsg) => {
        alert(errorMsg);
      },
    );
    e.target.value = "";
  };

  const renderMarkdown = (text: string) => (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[
        [
          rehypeSanitize,
          {
            ...defaultSchema,
            attributes: {
              ...defaultSchema.attributes,
              div: [
                ...(defaultSchema.attributes?.div || []),
                ["className", "math", "math-display"],
              ],
              span: [
                ...(defaultSchema.attributes?.span || []),
                ["className", "math", "math-inline"],
              ],
              code: [...(defaultSchema.attributes?.code || []), "className"],
            },
          },
        ],
        rehypeNumericColumns,
        [rehypeKatex, { output: "mathml" }],
      ]}
      components={{
        code: CodeBlock,
        table: MarkdownTable,
        // @ts-expect-error: math is not in Components type
        math: MathEquation,
      }}
    >
      {text}
    </ReactMarkdown>
  );

  const handleSendMessage = () => {
    void sendMessage(input, () => {
      setInput("");
      if (inputRef.current) inputRef.current.style.height = "";
    });
  };

  useEffect(() => {
    const ta = inputRef.current;
    if (!ta) return;
    ta.style.height = "auto";

    const computedStyle = window.getComputedStyle(ta);
    const maxHeightStr = computedStyle.maxHeight || "0px";
    const maxHeight = parseFloat(maxHeightStr.replace("px", "")) || Infinity;

    const newHeight = Math.min(ta.scrollHeight, maxHeight);
    ta.style.height = `${newHeight}px`;
    ta.style.overflow = ta.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [input]);

  const sessionUsage = useMemo(
    () => summarizeSessionUsage(messages),
    [messages],
  );

  const renderInputRow = (isCentered = false) => {
    const isKeyMissing = !apiKeys[provider];
    return (
      <div
        className={clsx(styles.inputRow, isCentered && styles.inputRowCentered)}
      >
        <div className={styles.inputColumn}>
          <div className={styles.inputWrapper}>
            {isKeyMissing && (
              <div className={styles.overlay} aria-hidden="true">
                <div className={styles.overlayContent}>
                  <div>
                    Please enter {PROVIDER_META[provider].article} API key in
                    settings
                  </div>
                </div>
              </div>
            )}

            <textarea
              ref={inputRef}
              className={styles.input}
              placeholder="Type a message..."
              aria-label="Message input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={waitingForReply || isKeyMissing}
            />
          </div>
          <div className={styles.inputToolbar}>
            <ModelPicker
              model={model}
              onChange={setModel}
              hasKey={{
                openai: Boolean(apiKeys.openai),
                anthropic: Boolean(apiKeys.anthropic),
                google: Boolean(apiKeys.google),
              }}
              disabled={waitingForReply}
            />
            {waitingForReply ? (
              <Tooltip text="Stop Response">
                <button
                  id="chat-stop-button"
                  className={styles.sendButton}
                  aria-label="Stop response"
                  onClick={stopReply}
                >
                  <StopIcon width="1em" height="1em" />
                </button>
              </Tooltip>
            ) : (
              <Tooltip text="Send Message">
                <button
                  id="chat-enter-button"
                  className={styles.sendButton}
                  aria-label="Send message"
                  onClick={handleSendMessage}
                  disabled={isKeyMissing || !input.trim()}
                >
                  <SendIcon width="1em" height="1em" />
                </button>
              </Tooltip>
            )}
          </div>
          <ChatInputOptions
            maxRounds={maxRounds}
            onMaxRoundsChange={setMaxRounds}
            confirmToolActions={confirmToolActions}
            onConfirmToolActionsChange={setConfirmToolActions}
            usage={sessionUsage}
            disabled={waitingForReply}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      className={clsx(styles.panel, !visible && styles.panelHidden)}
      aria-hidden={!visible ? "true" : undefined}
    >
      <div className={styles.titleRow}>
        <PanelTitle title="Chat" />
        <div>
          <button
            className={styles.titleButton}
            aria-label="Export Conversation"
            onClick={handleExport}
            disabled={!activeConversation || waitingForReply}
          >
            <Tooltip text="Export Conversation">
              <DownloadIcon height="0.75em" width="0.75em" />
            </Tooltip>
          </button>
          <button
            className={styles.titleButton}
            aria-label="Import Conversation"
            onClick={() => fileInputRef.current?.click()}
            disabled={waitingForReply}
          >
            <Tooltip text="Import Conversation">
              <UploadIcon height="0.75em" width="0.75em" />
            </Tooltip>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: "none" }}
            onChange={handleImport}
            aria-label="Import conversation file"
          />
          <button
            className={clsx(
              styles.titleButton,
              showSettings && styles.titleButtonActive,
            )}
            aria-expanded={showSettings}
            aria-label="Chat Settings"
            onClick={() => setShowSettings((show) => !show)}
          >
            <Tooltip text={showSettings ? "Close Settings" : "Chat Settings"}>
              <SettingsIcon height="0.75em" width="0.75em" />
            </Tooltip>
          </button>
        </div>
      </div>

      {conversationToDelete && (
        <div className={styles.confirmOverlay}>
          <div className={styles.confirmDialog}>
            <p>
              Are you sure you want to delete &quot;
              {conversationToDelete.title || "this conversation"}&quot;?
            </p>
            <div className={styles.confirmActions}>
              <button
                className={styles.dangerButton}
                onClick={handleDeleteConversation}
              >
                Delete
              </button>
              <button
                className={styles.secondaryButton}
                onClick={() => setConversationToDelete(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={styles.chatBox} role="region" aria-label="Chat panel">
        {showSettings ? (
          <ChatSettings
            apiKeys={apiKeys}
            setApiKey={setApiKey}
            confirmToolActions={confirmToolActions}
            setConfirmToolActions={setConfirmToolActions}
            showDebugDetails={showDebugDetails}
            setShowDebugDetails={setShowDebugDetails}
            onClose={() => setShowSettings(false)}
            waitingForReply={waitingForReply}
          />
        ) : (
          <div className={styles.chatContent}>
            {viewMode === "chat" && (
              <div className={styles.conversationTitleBar}>
                <button
                  type="button"
                  className={styles.backButton}
                  onClick={handleBackToStartup}
                  aria-label="Back to conversations"
                >
                  <ChevronDownIcon
                    width="0.85em"
                    height="0.85em"
                    style={{ transform: "rotate(90deg)" }}
                    aria-hidden
                  />
                  <span>All Chats</span>
                </button>

                <div className={styles.conversationTitleDivider} />

                {renameInput === null ? (
                  <Tooltip text="Rename Conversation">
                    <button
                      type="button"
                      className={styles.conversationTitleTrigger}
                      onClick={() => {
                        if (activeConversation) {
                          setRenameInput(activeConversation.title ?? "");
                        }
                      }}
                      disabled={!activeConversation}
                    >
                      <span className={styles.conversationTitleText}>
                        {activeConversation?.title || "New Conversation"}
                      </span>
                      {activeConversation && (
                        <PencilIcon
                          className={styles.conversationTitlePencil}
                          width="0.85em"
                          height="0.85em"
                        />
                      )}
                    </button>
                  </Tooltip>
                ) : (
                  <div className={styles.conversationTitleInputContainer}>
                    <input
                      ref={renameInputRef}
                      type="text"
                      placeholder="Conversation name"
                      className={styles.conversationTitleInput}
                      autoFocus
                      autoComplete="off"
                      value={renameInput}
                      onFocus={(e) => e.target.select()}
                      onBlur={() => setRenameInput(null)}
                      onChange={(e) => setRenameInput(e.target.value)}
                      onKeyDown={handleRenameKeyDown}
                    />
                    <IconButton
                      label="Confirm"
                      onClick={confirmRename}
                      onPointerDown={(e) => e.preventDefault()}
                    >
                      <CheckIcon width="1em" height="1em" />
                    </IconButton>
                    <IconButton
                      label="Cancel"
                      onClick={() => setRenameInput(null)}
                      onPointerDown={(e) => e.preventDefault()}
                    >
                      <CrossIcon width="1em" height="1em" />
                    </IconButton>
                  </div>
                )}
              </div>
            )}

            {viewMode === "startup" ? (
              !hasAnyApiKey ? (
                <ChatEntryPage
                  apiKeys={apiKeys}
                  setApiKey={setApiKey}
                  chatHistory={chatHistory}
                  onSelectConversation={handleSelectConversation}
                  onDeleteConversation={(conv) => setConversationToDelete(conv)}
                  waitingForReply={waitingForReply}
                  scrollRef={messagesRef}
                  onScroll={handleScroll}
                />
              ) : (
                <div
                  className={styles.messages}
                  ref={messagesRef}
                  onScroll={handleScroll}
                  data-testid="chat-messages-container"
                >
                  <div className={styles.emptyChatContainer}>
                    <button
                      type="button"
                      className={styles.newChatOption}
                      onClick={handleOpenNewChatPage}
                      disabled={waitingForReply}
                      aria-label="Start new conversation"
                    >
                      <div className={styles.newChatIconContainer}>
                        <PlusIcon width="1.1em" height="1.1em" aria-hidden />
                      </div>
                      <div className={styles.newChatTextContainer}>
                        <span className={styles.newChatTitle}>
                          New Conversation
                        </span>
                        <span className={styles.newChatSubtitle}>
                          Start a fresh chat with the assistant
                        </span>
                      </div>
                    </button>

                    <div className={styles.pastConversationsSection}>
                      <div className={styles.pastConversationsHeader}>
                        <span className={styles.pastConversationsTitle}>
                          Past Conversations
                        </span>
                        {chatHistory.length > 0 && (
                          <span className={styles.pastConversationsCount}>
                            {chatHistory.length}
                          </span>
                        )}
                      </div>

                      {chatHistory.length === 0 ? (
                        <div className={styles.emptyHistoryPlaceholder}>
                          <span className={styles.emptyHistoryTitle}>
                            No past conversations yet
                          </span>
                          <span className={styles.emptyHistoryHint}>
                            Click New Conversation above to start a chat.
                          </span>
                        </div>
                      ) : (
                        <div className={styles.pastConversationsList}>
                          {chatHistory
                            .slice()
                            .reverse()
                            .map((conv) => (
                              <PastConversationCard
                                key={conv.id}
                                conv={conv}
                                onSelect={() => handleSelectConversation(conv)}
                                onDelete={() => setConversationToDelete(conv)}
                                disabled={waitingForReply}
                              />
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            ) : messages.length === 0 ? (
              <div
                className={styles.newChatCenterWrapper}
                ref={messagesRef}
                onScroll={handleScroll}
                data-testid="new-chat-center-wrapper"
              >
                <div className={styles.newChatEmptyState}>
                  <div className={styles.newChatEmptyIcon}>
                    <RobotIcon width="2.2em" height="2.2em" />
                  </div>
                  <h3 className={styles.newChatEmptyTitle}>New Conversation</h3>
                  <p className={styles.newChatEmptySubtitle}>
                    Type a message below to begin chatting with the assistant.
                  </p>
                  <div className={styles.newChatInputContainer}>
                    {renderInputRow(true)}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div
                  className={styles.messages}
                  ref={messagesRef}
                  onScroll={handleScroll}
                  data-testid="chat-messages-container"
                >
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={clsx(
                        styles.message,
                        m.role === "user"
                          ? styles.messageUser
                          : styles.messageLlm,
                      )}
                    >
                      <div
                        data-testid="chat-message"
                        className={clsx(
                          styles.messageBubble,
                          m.thinking && styles.thinkingBubble,
                          m.isError && styles.errorBubble,
                        )}
                      >
                        {m.role === "llm" && !m.thinking && m.statusLog && (
                          <StatusLog steps={m.statusLog} running={false} />
                        )}

                        {m.executedTools && m.executedTools.length > 0 && (
                          <ToolActionList tools={m.executedTools} />
                        )}

                        {m.committedActions &&
                          m.committedActions.length > 0 && (
                            <CommittedActionsList
                              messageId={m.id}
                              actions={m.committedActions}
                              revertingActionId={revertingActionId}
                              currentProjectId={currentProjectId}
                              onRevertAction={handleRevertAction}
                              onReapplyAction={handleReapplyAction}
                            />
                          )}

                        {m.thinking ? (
                          <div className={styles.thinkingWrapper}>
                            {m.text && (
                              <div
                                className={styles.streamingText}
                                data-testid="streaming-text"
                              >
                                {renderMarkdown(m.text)}
                              </div>
                            )}
                            {m.statusLog && (
                              <StatusLog steps={m.statusLog} running={true} />
                            )}
                            <div className={styles.thinkingContainer}>
                              <PulseLoader size="8px" spacing="6px" />
                              <span className={styles.thinkingStatusText}>
                                {m.statusText || "Thinking..."}
                              </span>
                            </div>
                            {pendingConfirmation && (
                              <ConfirmationCard
                                request={pendingConfirmation.request}
                                onResolve={handleResolveConfirmation}
                              />
                            )}
                          </div>
                        ) : m.role === "llm" ? (
                          renderMarkdown(m.text)
                        ) : (
                          <div className={styles.plainText}>{m.text}</div>
                        )}

                        {m.role === "llm" && !m.thinking && (
                          <MessageToolbar
                            isCopied={copiedMessageId === m.id}
                            isInfoActive={activeInfoMessage?.id === m.id}
                            onCopy={() => handleCopyMessage(m.id, m.text)}
                            onOpenInfo={() => setActiveInfoMessage(m)}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {renderInputRow(false)}
              </>
            )}
          </div>
        )}
      </div>

      {activeInfoMessage && (
        <MessageInfoModal
          message={activeInfoMessage}
          fallbackModelId={model}
          provider={provider}
          showDebugDetails={showDebugDetails}
          onClose={() => setActiveInfoMessage(null)}
        />
      )}
    </div>
  );
};

export default ChatPanel;
