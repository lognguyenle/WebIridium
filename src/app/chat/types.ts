import type {
  ExecutedToolRecord,
  CommittedActionRecord,
  AgentDebugInfo,
} from "@/features/chat/harness";

export type Message = {
  id: string;
  role: "user" | "llm";
  text: string;
  timestamp?: number;
  thinking?: boolean;
  isError?: boolean;
  statusText?: string;
  /** Every progress update the reply went through, in order. */
  statusLog?: string[];
  executedTools?: ExecutedToolRecord[];
  committedActions?: CommittedActionRecord[];
  debugInfo?: AgentDebugInfo;
};

export const formatMessageDate = (timestamp?: number): string => {
  if (!timestamp) return "Unknown date";
  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return "Unknown date";
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
};
