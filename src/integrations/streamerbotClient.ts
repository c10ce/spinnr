// Minimal client for Streamer.bot's WebSocket server
// (https://docs.streamer.bot/api/websocket): Hello/Authenticate handshake,
// request/response by id, event subscription, and automatic reconnect.

export type SbStatus =
  | { state: "off" }
  | { state: "connecting" }
  | { state: "connected"; version?: string }
  | { state: "error"; message: string };

interface Pending {
  resolve: (v: Record<string, unknown>) => void;
  reject: (e: Error) => void;
  timer: number;
}

export interface SbClientOptions {
  url: string;
  password: string;
  /** Event subscriptions sent after connecting, e.g. { General: ["Custom"] }. */
  events: Record<string, string[]>;
  /** Every message that isn't a response to one of our requests. */
  onMessage: (msg: Record<string, unknown>) => void;
  onStatus: (s: SbStatus) => void;
}

async function sha256b64(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  let bin = "";
  for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Streamer.bot auth: b64(sha256(b64(sha256(password + salt)) + challenge)). */
export async function authString(password: string, salt: string, challenge: string): Promise<string> {
  return sha256b64((await sha256b64(password + salt)) + challenge);
}

export class StreamerbotClient {
  private ws: WebSocket | null = null;
  private pending = new Map<string, Pending>();
  private seq = 0;
  private retryMs = 1000;
  private retryTimer: number | undefined;
  private closed = false;
  private ready = false;

  constructor(private opts: SbClientOptions) {}

  get isReady(): boolean {
    return this.ready;
  }

  connect(): void {
    this.closed = false;
    this.opts.onStatus({ state: "connecting" });
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.opts.url);
    } catch (e) {
      this.opts.onStatus({ state: "error", message: `Bad address: ${(e as Error).message}` });
      return;
    }
    this.ws = ws;
    ws.onmessage = (e) => void this.onRaw(e.data);
    ws.onclose = () => {
      this.ready = false;
      this.failPending("Disconnected");
      if (this.closed) return;
      this.opts.onStatus({ state: "error", message: `Can't reach Streamer.bot at ${this.opts.url}; retrying…` });
      this.retryTimer = window.setTimeout(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 15000);
    };
  }

  close(): void {
    this.closed = true;
    this.ready = false;
    clearTimeout(this.retryTimer);
    this.failPending("Closed");
    this.ws?.close();
    this.ws = null;
    this.opts.onStatus({ state: "off" });
  }

  /** Send a request and wait for the response with the same id. */
  request(payload: Record<string, unknown>, timeoutMs = 5000): Promise<Record<string, unknown>> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected"));
    const id = `spinnr-${++this.seq}`;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${payload.request} timed out`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ ...payload, id }));
    });
  }

  async doAction(name: string, args: Record<string, unknown>): Promise<void> {
    const res = await this.request({ request: "DoAction", action: { name }, args });
    if (res.status !== "ok") throw new Error(String(res.error ?? `DoAction "${name}" failed`));
  }

  private async onRaw(raw: unknown): Promise<void> {
    if (typeof raw !== "string") return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      // A plain-text broadcast (WebsocketBroadcastString): pass it on as-is.
      this.opts.onMessage({ text: raw });
      return;
    }
    if (msg.request === "Hello") {
      await this.handshake(msg);
      return;
    }
    const id = typeof msg.id === "string" ? msg.id : undefined;
    const p = id ? this.pending.get(id) : undefined;
    if (p && id) {
      clearTimeout(p.timer);
      this.pending.delete(id);
      p.resolve(msg);
      return;
    }
    this.opts.onMessage(msg);
  }

  private async handshake(hello: Record<string, unknown>): Promise<void> {
    try {
      const auth = hello.authentication as { salt: string; challenge: string } | undefined;
      if (auth) {
        if (!this.opts.password) throw new Error("Streamer.bot requires a password (Settings → Streamer.bot)");
        const res = await this.request({
          request: "Authenticate",
          authentication: await authString(this.opts.password, auth.salt, auth.challenge),
        });
        if (res.status !== "ok") throw new Error("Wrong Streamer.bot password");
      }
      const sub = await this.request({ request: "Subscribe", events: this.opts.events });
      if (sub.status !== "ok") throw new Error(String(sub.error ?? "Subscribe failed"));
      this.ready = true;
      this.retryMs = 1000;
      const info = hello.info as { version?: string } | undefined;
      this.opts.onStatus({ state: "connected", version: info?.version });
    } catch (e) {
      // Don't hammer a server that rejected us; wait for a settings change.
      this.closed = true;
      this.ws?.close();
      this.opts.onStatus({ state: "error", message: (e as Error).message });
    }
  }

  private failPending(reason: string): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(reason));
    }
    this.pending.clear();
  }
}
