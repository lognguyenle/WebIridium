import { useState } from "react";
import clsx from "clsx";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  claudeCodeBridgeEnabledAtom,
  claudeCodeBridgePairingCodeAtom,
  claudeCodeBridgePortAtom,
  claudeCodeBridgeRetryAtom,
  claudeCodeBridgeStatusAtom,
} from "@/globals/claudeCodeBridge";
import { BRIDGE_DEFAULT_PORT } from "@/features/chat/bridge/bridgeClient";
import styles from "../ChatPanel.module.css";

/** Command that registers the published connector with Claude Code. */
export const BRIDGE_INSTALL_COMMAND =
  "claude mcp add webiridium --scope user -e WEBIRIDIUM_BRIDGE_ORIGINS=https://lognguyenle.github.io -- npx -y webiridium-mcp";

/** Published guide that walks Claude Code through the whole setup. */
export const BRIDGE_SETUP_GUIDE_URL =
  "https://sys-bio.github.io/WebIridium/claude-code-setup.md";

/** Message to paste into Claude Code so it does the setup itself. */
export const BRIDGE_SETUP_PROMPT = `Set up WebIridium for me by following ${BRIDGE_SETUP_GUIDE_URL}`;

const STATUS_TEXT = {
  off: "Not connected",
  connecting: "Connecting...",
  connected: "Connected to Claude Code",
} as const;

/**
 * Contents of the "Connect to Claude Code" settings section (the heading
 * comes from the accordion item that wraps it).
 */
export const ClaudeCodeBridgeSettings = () => {
  const [enabled, setEnabled] = useAtom(claudeCodeBridgeEnabledAtom);
  const [savedCode, setSavedCode] = useAtom(claudeCodeBridgePairingCodeAtom);
  const [savedPort, setSavedPort] = useAtom(claudeCodeBridgePortAtom);
  const status = useAtomValue(claudeCodeBridgeStatusAtom);

  const [code, setCode] = useState(savedCode);
  const [port, setPort] = useState(String(savedPort));
  const portNumber = Number(port);
  const portValid =
    Number.isInteger(portNumber) && portNumber > 0 && portNumber < 65536;

  const [copied, setCopied] = useState<"prompt" | "command" | null>(null);
  const handleCopy = (which: "prompt" | "command") => {
    navigator.clipboard
      ?.writeText(
        which === "prompt" ? BRIDGE_SETUP_PROMPT : BRIDGE_INSTALL_COMMAND,
      )
      .then(() => {
        setCopied(which);
        setTimeout(
          () => setCopied((current) => (current === which ? null : current)),
          2000,
        );
      })
      .catch(() => {
        // Clipboard blocked: the command is still visible to copy by hand
      });
  };

  const setRetry = useSetAtom(claudeCodeBridgeRetryAtom);
  // After an error (wrong code, another tab took over) the fields unlock so
  // the user can fix them and connect again without disconnecting first.
  const locked = enabled && status.state !== "error";

  const handleConnect = () => {
    setSavedCode(code.trim());
    setSavedPort(portNumber);
    setEnabled(true);
    setRetry((n) => n + 1);
  };

  const statusText =
    status.state === "waiting" || status.state === "error"
      ? status.message
      : STATUS_TEXT[status.state];

  return (
    <>
      <details className={styles.bridgeGuide}>
        <summary className={styles.disclosure}>Installation guide</summary>
        <p>
          The quickest way: paste this into a Claude Code session and it
          installs the connector for you, then gives you the pairing code.
        </p>
        <div className={clsx(styles.bridgeCommand, styles.bridgeCommandWrap)}>
          <code>{BRIDGE_SETUP_PROMPT}</code>
          <button
            type="button"
            className={styles.apiKeyButton}
            aria-label={copied === "prompt" ? "Copied" : "Copy setup prompt"}
            onClick={() => handleCopy("prompt")}
          >
            {copied === "prompt" ? "Copied" : "Copy"}
          </button>
        </div>
        <p>Or set it up by hand:</p>
        <ol>
          <li>
            Install{" "}
            <a href="https://nodejs.org" target="_blank" rel="noreferrer">
              Node.js
            </a>{" "}
            18 or later and{" "}
            <a
              href="https://docs.claude.com/en/docs/claude-code/overview"
              target="_blank"
              rel="noreferrer"
            >
              Claude Code
            </a>
            .
          </li>
          <li>
            Add the connector to Claude Code by running this in a terminal:
            <div className={styles.bridgeCommand}>
              <code>{BRIDGE_INSTALL_COMMAND}</code>
              <button
                type="button"
                className={styles.apiKeyButton}
                aria-label={
                  copied === "command" ? "Copied" : "Copy install command"
                }
                onClick={() => handleCopy("command")}
              >
                {copied === "command" ? "Copied" : "Copy"}
              </button>
            </div>
          </li>
          <li>
            Start Claude Code and ask it to connect to WebIridium. It replies
            with a pairing code.
          </li>
          <li>
            Paste the code below and click Connect. Leave the port at{" "}
            {BRIDGE_DEFAULT_PORT} unless you set WEBIRIDIUM_BRIDGE_PORT for the
            connector.
          </li>
        </ol>
        <p>
          This tab reconnects by itself after a reload or a Claude Code restart.
          Only one tab can be connected at a time.
        </p>
      </details>
      <div className={styles.apiKeyRow}>
        <input
          type="password"
          className={styles.apiKeyInput}
          placeholder="Pairing code"
          aria-label="Claude Code pairing code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          disabled={locked}
        />
        <input
          type="number"
          className={styles.apiKeyInput}
          style={{ maxWidth: "6em" }}
          placeholder={String(BRIDGE_DEFAULT_PORT)}
          aria-label="Claude Code connector port"
          value={port}
          onChange={(e) => setPort(e.target.value)}
          disabled={locked}
        />
      </div>
      <div className={styles.fieldFooter}>
        <div className={styles.settingsNote} role="status">
          {statusText}
        </div>
        {locked ? (
          <button
            className={styles.clearKeyButton}
            onClick={() => setEnabled(false)}
          >
            Disconnect
          </button>
        ) : (
          <button
            className={styles.clearKeyButton}
            onClick={handleConnect}
            disabled={!code.trim() || !portValid}
          >
            {enabled ? "Try again" : "Connect"}
          </button>
        )}
      </div>
    </>
  );
};

export default ClaudeCodeBridgeSettings;
