/**
 * WebSocket client that pairs this tab with the local webiridium-mcp bridge
 * (published separately), so Claude Code can call the harness tools here.
 */

import { type AgentTool, type ToolExecutionResult } from "../harness/types";

export type BridgeStatus =
  | { state: "off" }
  | { state: "connecting" }
  | { state: "connected" }
  /** Bridge not reachable; retrying in the background. */
  | { state: "waiting"; message: string }
  /** Needs the user to fix something (e.g. wrong code); not retrying. */
  | { state: "error"; message: string };

export interface BridgeClientOptions {
  port: number;
  pairingCode: string;
  tools: AgentTool[];
  runTool: (call: {
    id: string;
    name: string;
    arguments: Record<string, any>;
  }) => Promise<ToolExecutionResult>;
  onStatus: (status: BridgeStatus) => void;
  /** For tests. */
  WebSocketImpl?: typeof WebSocket;
  retryDelayMs?: number;
}

/** A message from the bridge; fields are checked before use. */
interface BridgeMessage {
  type?: unknown;
  message?: unknown;
  id?: unknown;
  name?: unknown;
  arguments?: unknown;
}

export const toMcpTools = (tools: AgentTool[]) =>
  tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.parameters,
  }));

export const BRIDGE_DEFAULT_PORT = 7323;

export class BridgeClient {
  private socket: WebSocket | null = null;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  /** Failed attempts since the last successful pairing, for backoff. */
  private attempts = 0;
  /** Calls run one at a time so approval dialogs never stack. */
  private queue: Promise<void> = Promise.resolve();
  private readonly opts: BridgeClientOptions;

  constructor(opts: BridgeClientOptions) {
    this.opts = opts;
  }

  start() {
    this.stopped = false;
    this.attempts = 0;
    this.opts.onStatus({ state: "connecting" });
    this.connect();
  }

  stop() {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.socket?.close(1000, "Disconnected by user");
    this.socket = null;
    this.opts.onStatus({ state: "off" });
  }

  private connect() {
    const Impl = this.opts.WebSocketImpl ?? WebSocket;
    let socket: WebSocket;
    try {
      socket = new Impl(`ws://127.0.0.1:${this.opts.port}`);
    } catch (err: unknown) {
      this.opts.onStatus({
        state: "error",
        message: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    this.socket = socket;
    let welcomed = false;
    let fatal: string | null = null;

    socket.onopen = () => {
      socket.send(
        JSON.stringify({
          type: "hello",
          token: this.opts.pairingCode,
          tools: toMcpTools(this.opts.tools),
        }),
      );
    };

    socket.onmessage = (event: MessageEvent) => {
      let msg: BridgeMessage | null;
      try {
        msg = JSON.parse(String(event.data)) as BridgeMessage | null;
      } catch {
        return;
      }
      if (msg?.type === "welcome") {
        welcomed = true;
        this.attempts = 0;
        this.opts.onStatus({ state: "connected" });
      } else if (msg?.type === "error") {
        fatal =
          typeof msg.message === "string"
            ? msg.message
            : "The bridge refused the connection";
      } else if (msg?.type === "call" && welcomed) {
        this.enqueueCall(socket, msg);
      }
    };

    socket.onclose = (event: CloseEvent) => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.stopped) return;
      if (fatal || event.code === 4003) {
        this.opts.onStatus({
          state: "error",
          message: `${fatal ?? "Wrong pairing code"}. Ask Claude Code for the current pairing code, paste it and click Try again.`,
        });
        return;
      }
      if (event.code === 4000) {
        this.opts.onStatus({
          state: "error",
          message:
            "Another WebIridium tab connected to Claude Code instead. Click Try again to use this tab.",
        });
        return;
      }
      this.opts.onStatus({
        state: "waiting",
        message: welcomed
          ? "Lost connection to Claude Code. Reconnecting..."
          : "Waiting for Claude Code. Start a Claude Code session that has the webiridium connector and this tab connects by itself.",
      });
      // Reconnect fast at first (another copy of the connector usually takes
      // over within a second), then back off while Claude Code isn't running.
      const base = this.opts.retryDelayMs ?? 500;
      const delay = Math.min(base * 2 ** this.attempts, 5000);
      this.attempts++;
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
  }

  private enqueueCall(socket: WebSocket, msg: BridgeMessage) {
    const id = msg.id;
    this.queue = this.queue.then(async () => {
      const result = await this.opts
        .runTool({
          id: `bridge-${String(id)}`,
          name: String(msg.name),
          arguments:
            msg.arguments && typeof msg.arguments === "object"
              ? (msg.arguments as Record<string, any>)
              : {},
        })
        .catch(
          (err: unknown): ToolExecutionResult => ({
            success: false,
            message: `Tool execution failed: ${err instanceof Error ? err.message : String(err)}`,
            error: String(err),
          }),
        );
      if (socket.readyState === 1 /* OPEN */) {
        socket.send(JSON.stringify({ type: "result", id, result }));
      }
    });
  }
}
