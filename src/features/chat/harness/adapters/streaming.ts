/**
 * Shared helpers for reading streamed (Server-Sent Events) responses from the
 * provider APIs in the browser.
 */

export interface ServerSentEvent {
  /** The `event:` field, if the provider sends one. */
  event?: string;
  /** The `data:` payload (multiple data lines joined by newlines). */
  data: string;
}

/**
 * True when the response is an event stream we can read incrementally.
 * Anything else (including JSON from test mocks) falls back to `resp.json()`.
 */
export const isEventStream = (resp: Response): boolean =>
  Boolean(resp.body) &&
  (resp.headers?.get?.("content-type") ?? "").includes("text/event-stream");

const parseEventBlock = (block: string): ServerSentEvent | null => {
  let event: string | undefined;
  const dataLines: string[] = [];
  for (const rawLine of block.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") dataLines.push(value);
  }
  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join("\n") };
};

/**
 * Reads an SSE body and calls `onEvent` for each complete event, in order.
 * Resolves when the stream ends; rejects if the read fails or is aborted.
 */
export const readServerSentEvents = async (
  resp: Response,
  onEvent: (event: ServerSentEvent) => void,
): Promise<void> => {
  const reader = resp.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const flush = (final: boolean) => {
    buffer = buffer.replace(/\r\n/g, "\n");
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const parsed = parseEventBlock(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      if (parsed) onEvent(parsed);
      boundary = buffer.indexOf("\n\n");
    }
    if (final && buffer.trim()) {
      const parsed = parseEventBlock(buffer);
      buffer = "";
      if (parsed) onEvent(parsed);
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    flush(false);
  }
  buffer += decoder.decode();
  flush(true);
};

/** Parses one event's JSON payload, with a clear error on bad data. */
export const parseEventJson = <T>(provider: string, data: string): T => {
  try {
    return JSON.parse(data) as T;
  } catch {
    throw new Error(
      `${provider} stream error: could not parse event ${data.slice(0, 100)}`,
    );
  }
};
