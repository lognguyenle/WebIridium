import type { ChatConversation } from "@/globals/chat";
import type { Message } from "./types";
import { MAX_STATUS_STEPS } from "./statusSteps";

export const exportConversation = (conversation: ChatConversation) => {
  const json = JSON.stringify(conversation, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${conversation.title ?? "conversation"}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

export const importConversationFromFile = (
  file: File,
  onSuccess: (conversation: ChatConversation, messages: Message[]) => void,
  onError: (errorMessage: string) => void,
) => {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result as string) as Record<
        string,
        unknown
      >;
      if (!data.id || !data.messages || !data.unixTimestampMs) {
        onError(
          "Invalid conversation file: missing required fields (id, messages, unixTimestampMs).",
        );
        return;
      }
      const conv = data as unknown as ChatConversation;
      const messages: Message[] = conv.messages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        timestamp:
          m.timestamp || (Number(m.id) > 1000000000 ? Number(m.id) : undefined),
        isError: m.isError,
        statusText: m.statusText,
        // Untrusted file: keep only strings, and only so many
        statusLog: Array.isArray(m.statusLog)
          ? m.statusLog
              .filter((s): s is string => typeof s === "string")
              .slice(-MAX_STATUS_STEPS)
          : undefined,
        executedTools: m.executedTools,
        // Imported files are untrusted: keep the action history for display,
        // but drop revert data and project binding so nothing in the file can
        // be applied to the user's projects via Revert / Re-apply.
        committedActions: m.committedActions?.map(
          ({ revertData: _revertData, projectId: _projectId, ...rest }) => rest,
        ),
        debugInfo: m.debugInfo,
      }));
      onSuccess(conv, messages);
    } catch {
      onError(
        "Failed to parse conversation file. Please ensure it is valid JSON.",
      );
    }
  };
  reader.readAsText(file);
};
