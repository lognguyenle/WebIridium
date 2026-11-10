import clsx from "clsx";
import PanelTitle from "@/components/PanelTitle";
import { Tooltip } from "@/components/Tooltip";
import SettingsIcon from "@/assets/icons/SettingsIcon.svg?react";
import DownloadIcon from "@/assets/icons/DownloadIcon.svg?react";
import UploadIcon from "@/assets/icons/UploadIcon.svg?react";
import styles from "../ChatPanel.module.css";

export interface ChatHeaderProps {
  hasActiveConversation: boolean;
  waitingForReply: boolean;
  showSettings: boolean;
  onExport: () => void;
  onImportClick: () => void;
  onToggleSettings: () => void;
  fileInputRef?: React.RefObject<HTMLInputElement | null>;
  onImportChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const ChatHeader = ({
  hasActiveConversation,
  waitingForReply,
  showSettings,
  onExport,
  onImportClick,
  onToggleSettings,
  fileInputRef,
  onImportChange,
}: ChatHeaderProps) => {
  return (
    <div className={styles.titleRow}>
      <PanelTitle title="Chat" />
      <div>
        <button
          className={styles.titleButton}
          aria-label="Export Conversation"
          onClick={onExport}
          disabled={!hasActiveConversation || waitingForReply}
        >
          <Tooltip text="Export Conversation">
            <DownloadIcon height="0.75em" width="0.75em" />
          </Tooltip>
        </button>
        <button
          className={styles.titleButton}
          aria-label="Import Conversation"
          onClick={onImportClick}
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
          onChange={onImportChange}
          aria-label="Import conversation file"
        />
        <button
          className={clsx(
            styles.titleButton,
            showSettings && styles.titleButtonActive,
          )}
          aria-expanded={showSettings}
          aria-label="Chat Settings"
          onClick={onToggleSettings}
        >
          <Tooltip text={showSettings ? "Close Settings" : "Chat Settings"}>
            <SettingsIcon height="0.75em" width="0.75em" />
          </Tooltip>
        </button>
      </div>
    </div>
  );
};

export default ChatHeader;
