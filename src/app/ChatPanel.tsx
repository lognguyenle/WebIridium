import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useSetAtom, useStore } from "jotai";
import clsx from "clsx";

import {
  chatHistoryAtom,
  activeConversationAtom,
  upsertActiveConversationAtom,
  deleteConversationAtom,
  openAiApiKeyAtom,
  claudeApiKeyAtom,
  systemPromptAtom,
  modelAtom,
  AVAILABLE_MODELS,
  confirmToolActionsAtom,
  showDebugDetailsAtom,
  type ChatConversation,
} from "@/globals/chat";
import styles from "./ChatPanel.module.css";
import { getJotaiToolContext } from "@/features/chat/harness";

import {
  type Message,
  ChatSettings,
  ChatEntryPage,
  MessageInfoModal,
  DeleteConversationDialog,
  ChatHeader,
  ConversationTitleBar,
  ChatStartupView,
  NewChatGreeting,
  ChatInputRow,
  ChatMessageList,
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [openAiApiKey, setOpenAiApiKey] = useAtom(openAiApiKeyAtom);
  const [claudeApiKey, setClaudeApiKey] = useAtom(claudeApiKeyAtom);
  const [systemPrompt] = useAtom(systemPromptAtom);
  const [model, setModel] = useAtom(modelAtom);
  const activeModelObj = AVAILABLE_MODELS.find((m) => m.id === model);
  const isClaude = activeModelObj?.provider === "anthropic";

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

  const hasAnyApiKey = Boolean(openAiApiKey || claudeApiKey);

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
  } = useChatEngine({
    model,
    openAiApiKey,
    claudeApiKey,
    isClaude,
    systemPrompt,
    confirmToolActions,
    toolContext,
    onSaveConversation: handleSaveConversation,
  });

  const { messagesRef, handleScroll, resetScroll } = useChatScroll({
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
  };

  const handleBackToStartup = () => {
    setViewMode("startup");
    setMessages([]);
    setActiveConversation(null);
    resetScroll();
  };

  const handleSelectConversation = (conv: ChatConversation) => {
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
        executedTools: m.executedTools,
        committedActions: m.committedActions,
        debugInfo: m.debugInfo,
      })),
    );
    setActiveConversation(conv);
  };

  const handleRenameConversation = (newTitle: string) => {
    if (activeConversation) {
      upsertActiveConversation({
        messages: activeConversation.messages,
        title: newTitle,
      });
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
        upsertActiveConversation({
          messages: conv.messages,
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

  const handleSendMessage = () => {
    void sendMessage(input, () => {
      setInput("");
    });
  };

  return (
    <div
      className={clsx(styles.panel, !visible && styles.panelHidden)}
      aria-hidden={!visible ? "true" : undefined}
    >
      <ChatHeader
        hasActiveConversation={Boolean(activeConversation)}
        waitingForReply={waitingForReply}
        showSettings={showSettings}
        onExport={handleExport}
        onImportClick={() => fileInputRef.current?.click()}
        onToggleSettings={() => setShowSettings((show) => !show)}
        fileInputRef={fileInputRef}
        onImportChange={handleImport}
      />

      {conversationToDelete && (
        <DeleteConversationDialog
          title={conversationToDelete.title}
          onConfirm={handleDeleteConversation}
          onCancel={() => setConversationToDelete(null)}
        />
      )}

      <div className={styles.chatBox} role="region" aria-label="Chat panel">
        {showSettings ? (
          <ChatSettings
            openAiApiKey={openAiApiKey}
            setOpenAiApiKey={setOpenAiApiKey}
            claudeApiKey={claudeApiKey}
            setClaudeApiKey={setClaudeApiKey}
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
              <ConversationTitleBar
                title={activeConversation?.title}
                hasActiveConversation={Boolean(activeConversation)}
                onBack={handleBackToStartup}
                onRename={handleRenameConversation}
              />
            )}

            {viewMode === "startup" ? (
              !hasAnyApiKey ? (
                <ChatEntryPage
                  openAiApiKey={openAiApiKey}
                  setOpenAiApiKey={setOpenAiApiKey}
                  claudeApiKey={claudeApiKey}
                  setClaudeApiKey={setClaudeApiKey}
                  chatHistory={chatHistory}
                  onSelectConversation={handleSelectConversation}
                  onDeleteConversation={(conv) => setConversationToDelete(conv)}
                  waitingForReply={waitingForReply}
                  scrollRef={messagesRef}
                  onScroll={handleScroll}
                />
              ) : (
                <ChatStartupView
                  chatHistory={chatHistory}
                  waitingForReply={waitingForReply}
                  onNewChat={handleOpenNewChatPage}
                  onSelectConversation={handleSelectConversation}
                  onDeleteConversation={(conv) => setConversationToDelete(conv)}
                  scrollRef={messagesRef}
                  onScroll={handleScroll}
                />
              )
            ) : messages.length === 0 ? (
              <NewChatGreeting scrollRef={messagesRef} onScroll={handleScroll}>
                <ChatInputRow
                  input={input}
                  onChangeInput={setInput}
                  onSendMessage={handleSendMessage}
                  waitingForReply={waitingForReply}
                  isClaude={isClaude}
                  hasOpenAiKey={Boolean(openAiApiKey)}
                  hasClaudeKey={Boolean(claudeApiKey)}
                  model={model}
                  onChangeModel={setModel}
                  isCentered={true}
                  autoFocus={true}
                />
              </NewChatGreeting>
            ) : (
              <>
                <ChatMessageList
                  messages={messages}
                  scrollRef={messagesRef}
                  onScroll={handleScroll}
                  revertingActionId={revertingActionId}
                  onRevertAction={handleRevertAction}
                  onReapplyAction={handleReapplyAction}
                  pendingConfirmation={pendingConfirmation}
                  onResolveConfirmation={handleResolveConfirmation}
                  copiedMessageId={copiedMessageId}
                  activeInfoMessageId={activeInfoMessage?.id}
                  onCopyMessage={handleCopyMessage}
                  onOpenInfo={(m) => setActiveInfoMessage(m)}
                />
                <ChatInputRow
                  input={input}
                  onChangeInput={setInput}
                  onSendMessage={handleSendMessage}
                  waitingForReply={waitingForReply}
                  isClaude={isClaude}
                  hasOpenAiKey={Boolean(openAiApiKey)}
                  hasClaudeKey={Boolean(claudeApiKey)}
                  model={model}
                  onChangeModel={setModel}
                  isCentered={false}
                />
              </>
            )}
          </div>
        )}
      </div>

      {activeInfoMessage && (
        <MessageInfoModal
          message={activeInfoMessage}
          fallbackModelId={model}
          isClaude={isClaude}
          showDebugDetails={showDebugDetails}
          onClose={() => setActiveInfoMessage(null)}
        />
      )}
    </div>
  );
};

export default ChatPanel;
