import { useState } from "react";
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
  "claude mcp add webiridium --scope user -- npx -y webiridium-mcp";

const STATUS_TEXT = {
  off: "Not connected",
  connecting: "Connecting...",
  connected: "Connected to Claude Code",
} as const;

/** Settings section for pairing this tab with the Claude Code connector. */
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

  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard
      ?.writeText(BRIDGE_INSTALL_COMMAND)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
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
    <div className={styles.settingsSection}>
      <div className={styles.settingsLabel}>Connect to Claude Code</div>
      <div className={styles.settingsNote}>
        Lets Claude Code, Anthropic&apos;s coding assistant, work with the
        project open in this tab: it can read the model and results, change
        simulation settings, run simulations, edit the model and move sliders.
        Changes still show the approval dialog here unless &quot;Ask for user
        confirmation&quot; is off. The connector runs on your computer, and this
        tab talks to it only on 127.0.0.1.
      </div>
      <details className={styles.bridgeGuide}>
        <summary>Installation guide</summary>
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
                onClick={handleCopy}
              >
                {copied ? "Copied" : "Copy"}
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
        {locked ? (
          <button
            className={styles.apiKeyButton}
            onClick={() => setEnabled(false)}
          >
            Disconnect
          </button>
        ) : (
          <button
            className={styles.apiKeyButton}
            onClick={handleConnect}
            disabled={!code.trim() || !portValid}
          >
            {enabled ? "Try again" : "Connect"}
          </button>
        )}
      </div>
      <div className={styles.settingsNote} role="status">
        {statusText}
      </div>
    </div>
  );
};

export default ClaudeCodeBridgeSettings;
