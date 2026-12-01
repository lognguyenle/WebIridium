import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  type Mock,
} from "vitest";
import { BridgeClient, type BridgeStatus } from "../chat/bridge/bridgeClient";
import { executeToolCall } from "../chat/bridge/executeToolCall";
import type { AgentTool, ToolContext } from "../chat/harness/types";

vi.mock("../chat/harness/context/stateSnapshot", () => ({
  formatCurrentApplicationState: () => "STATE",
}));

class FakeSocket {
  static instances: FakeSocket[] = [];
  readyState = 0;
  sent: any[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  // test helpers
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  serverClose(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const context = {
  get: () => undefined,
  set: () => undefined,
} as unknown as ToolContext;

const readTool: AgentTool = {
  name: "read_thing",
  description: "Reads",
  parameters: { type: "object", properties: {} },
  execute: () => ({ success: true, message: "read ok", data: { x: 1 } }),
};

const writeTool: AgentTool = {
  name: "write_thing",
  description: "Writes",
  parameters: {
    type: "object",
    properties: { value: { type: "number" } },
    required: ["value"],
  },
  mutatesState: true,
  validate: (args) =>
    typeof args.value === "number"
      ? null
      : { success: false, message: "value must be a number", error: "BAD" },
  describeAction: (args) => `Set value to ${args.value}`,
  execute: vi.fn(() => ({ success: true, message: "written" })),
};

const tools = [readTool, writeTool];

describe("executeToolCall", () => {
  beforeEach(() => vi.mocked(writeTool.execute).mockClear());

  it("runs read-only tools without asking", async () => {
    const onConfirmAction = vi.fn();
    const result = await executeToolCall(
      { id: "1", name: "read_thing", arguments: {} },
      { tools, context, requireConfirmation: true, onConfirmAction },
    );
    expect(result).toMatchObject({ success: true, data: { x: 1 } });
    expect(onConfirmAction).not.toHaveBeenCalled();
  });

  it("rejects invalid input before asking the user", async () => {
    const onConfirmAction = vi.fn();
    const result = await executeToolCall(
      { id: "1", name: "write_thing", arguments: { value: "no" } },
      { tools, context, requireConfirmation: true, onConfirmAction },
    );
    expect(result.error).toBe("BAD");
    expect(onConfirmAction).not.toHaveBeenCalled();
    expect(writeTool.execute).not.toHaveBeenCalled();
  });

  it("does not run a declined change", async () => {
    const result = await executeToolCall(
      { id: "1", name: "write_thing", arguments: { value: 3 } },
      {
        tools,
        context,
        requireConfirmation: true,
        onConfirmAction: (req) => {
          expect(req.description).toBe("Set value to 3");
          return Promise.resolve(false);
        },
      },
    );
    expect(result.error).toBe("USER_DECLINED_ACTION");
    expect(writeTool.execute).not.toHaveBeenCalled();
  });

  it("runs an approved change and attaches the new state", async () => {
    const result = await executeToolCall(
      { id: "1", name: "write_thing", arguments: { value: 3 } },
      {
        tools,
        context,
        requireConfirmation: true,
        onConfirmAction: () => Promise.resolve(true),
      },
    );
    expect(result).toMatchObject({
      success: true,
      verifiedPostActionState: "STATE",
    });
  });

  it("skips the dialog when confirmations are turned off", async () => {
    const onConfirmAction = vi.fn();
    const result = await executeToolCall(
      { id: "1", name: "write_thing", arguments: { value: 3 } },
      { tools, context, requireConfirmation: false, onConfirmAction },
    );
    expect(result.success).toBe(true);
    expect(onConfirmAction).not.toHaveBeenCalled();
  });

  it("reports unknown tools", async () => {
    const result = await executeToolCall(
      { id: "1", name: "nope", arguments: {} },
      { tools, context, requireConfirmation: true, onConfirmAction: vi.fn() },
    );
    expect(result.error).toBe("UNKNOWN_TOOL");
  });
});

describe("BridgeClient", () => {
  let statuses: BridgeStatus[];
  let runTool: Mock<
    (call: { name: string }) => Promise<{ success: boolean; message: string }>
  >;

  const makeClient = () =>
    new BridgeClient({
      port: 7323,
      pairingCode: "secret",
      tools,
      runTool,
      onStatus: (s) => statuses.push(s),
      WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
      retryDelayMs: 1000,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.instances = [];
    statuses = [];
    runTool = vi.fn((call: { name: string }) =>
      Promise.resolve({ success: true, message: `ran ${call.name}` }),
    );
  });
  afterEach(() => vi.useRealTimers());

  it("sends the pairing code and tool schemas on connect", () => {
    makeClient().start();
    const socket = FakeSocket.instances[0];
    expect(socket.url).toBe("ws://127.0.0.1:7323");
    socket.open();
    expect(socket.sent[0]).toEqual({
      type: "hello",
      token: "secret",
      tools: [
        {
          name: "read_thing",
          description: "Reads",
          inputSchema: readTool.parameters,
        },
        {
          name: "write_thing",
          description: "Writes",
          inputSchema: writeTool.parameters,
        },
      ],
    });
    socket.receive({ type: "welcome" });
    expect(statuses.at(-1)).toEqual({ state: "connected" });
  });

  it("runs calls one at a time and returns their results", async () => {
    makeClient().start();
    const socket = FakeSocket.instances[0];
    socket.open();
    socket.receive({ type: "welcome" });
    socket.receive({ type: "call", id: 1, name: "read_thing", arguments: {} });
    socket.receive({
      type: "call",
      id: 2,
      name: "write_thing",
      arguments: { value: 1 },
    });
    await vi.runAllTimersAsync();
    expect(runTool.mock.calls.map((c) => c[0].name)).toEqual([
      "read_thing",
      "write_thing",
    ]);
    expect(socket.sent.slice(1)).toEqual([
      {
        type: "result",
        id: 1,
        result: { success: true, message: "ran read_thing" },
      },
      {
        type: "result",
        id: 2,
        result: { success: true, message: "ran write_thing" },
      },
    ]);
  });

  it("ignores calls before the bridge accepts the pairing code", async () => {
    makeClient().start();
    const socket = FakeSocket.instances[0];
    socket.open();
    socket.receive({ type: "call", id: 1, name: "read_thing", arguments: {} });
    await vi.runAllTimersAsync();
    expect(runTool).not.toHaveBeenCalled();
  });

  it("retries when the bridge is not running", () => {
    makeClient().start();
    FakeSocket.instances[0].serverClose(1006);
    expect(statuses.at(-1)?.state).toBe("waiting");
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it("backs off between retries and resets after pairing", () => {
    makeClient().start();
    FakeSocket.instances[0].serverClose(1006);
    vi.advanceTimersByTime(1000); // 1st retry after the 1000 ms base
    FakeSocket.instances[1].serverClose(1006);
    vi.advanceTimersByTime(1999);
    expect(FakeSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1); // 2nd retry after 2000 ms
    expect(FakeSocket.instances).toHaveLength(3);
    const socket = FakeSocket.instances[2];
    socket.open();
    socket.receive({ type: "welcome" });
    socket.serverClose(1006); // dropped after pairing: fast retry again
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.instances).toHaveLength(4);
    // Status stays "waiting" while retrying instead of flashing "connecting"
    expect(statuses.filter((s) => s.state === "connecting")).toHaveLength(1);
  });

  it("stops retrying after a wrong pairing code", () => {
    makeClient().start();
    const socket = FakeSocket.instances[0];
    socket.open();
    socket.receive({ type: "error", message: "Wrong pairing code" });
    socket.serverClose(4003);
    const last = statuses.at(-1);
    expect(last?.state).toBe("error");
    expect(last?.state === "error" && last.message).toMatch(
      /^Wrong pairing code\. .*Try again/,
    );
    vi.advanceTimersByTime(10_000);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("does not reconnect after stop", () => {
    const client = makeClient();
    client.start();
    const socket = FakeSocket.instances[0];
    client.stop();
    socket.serverClose(1000);
    vi.advanceTimersByTime(10_000);
    expect(FakeSocket.instances).toHaveLength(1);
    expect(statuses.at(-1)).toEqual({ state: "off" });
  });
});
