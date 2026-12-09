import type { Bus, Commands, CommandResult } from "../core/bus";
import type { Integration } from "./index";
import type { StreamerbotConfig } from "../core/types";
import { store } from "../core/store";
import { StreamerbotClient, type SbStatus } from "./streamerbotClient";

// Spinnr ⇄ Streamer.bot.
//
// Out: on each win (and optionally each elimination / spin start) Spinnr runs
// a Streamer.bot action by name with these arguments:
//   spinnrWinner, spinnrWinnerId, spinnrWheel, spinnrKind ("win" | "eliminated"),
//   spinnrRemaining (entries still on the wheel)
//
// In: a Streamer.bot action broadcasts a JSON command over its WebSocket server,
//   CPH.WebsocketBroadcastJson("{\"spinnr\":\"spin\"}");
// Commands: spin, addEntry, removeEntry, selectWheel, restoreEntries, with the
// same fields as the bus commands (label, weight, unique, wheel).

export interface SbActivity {
  at: number;
  text: string;
  ok: boolean;
}

type Listener = (status: SbStatus, activity: SbActivity[]) => void;

const COMMANDS: Record<string, keyof Commands> = {
  spin: "spin",
  addentry: "addEntry",
  add: "addEntry",
  removeentry: "removeEntry",
  remove: "removeEntry",
  selectwheel: "selectWheel",
  select: "selectWheel",
  restoreentries: "restoreEntries",
  restore: "restoreEntries",
};

/** Find a {"spinnr": "..."} command wherever the broadcast put it. */
export function findCommand(msg: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 3 || msg === null || msg === undefined) return null;
  if (typeof msg === "string") {
    const t = msg.trim();
    if (!t.startsWith("{")) return null;
    try { return findCommand(JSON.parse(t), depth + 1); } catch { return null; }
  }
  if (typeof msg !== "object") return null;
  const o = msg as Record<string, unknown>;
  if (typeof o.spinnr === "string") return o;
  for (const key of ["data", "text", "message", "payload"]) {
    const found = findCommand(o[key], depth + 1);
    if (found) return found;
  }
  return null;
}

class StreamerbotIntegration implements Integration {
  id = "streamerbot";
  name = "Streamer.bot";
  private bus: Bus | null = null;
  private client: StreamerbotClient | null = null;
  private configKey = "";
  private offs: (() => void)[] = [];
  private listeners = new Set<Listener>();
  status: SbStatus = { state: "off" };
  activity: SbActivity[] = [];

  start(bus: Bus): void {
    this.bus = bus;
    this.offs.push(
      store.subscribe(() => this.applyConfig()),
      bus.on("spin:start", ({ wheelName }) => {
        const action = this.config.spinStartAction.trim();
        if (action) void this.run(action, { spinnrWheel: wheelName });
      }),
      bus.on("spin:end", ({ wheelId, wheelName, winner, kind }) => {
        const c = this.config;
        const action = (kind === "win" ? c.winnerAction : c.eliminatedAction).trim();
        if (!action) return;
        const remaining = store.findWheel(wheelId)?.entries.filter((e) => e.enabled).length ?? 0;
        void this.run(action, {
          spinnrWinner: winner.label,
          spinnrWinnerId: winner.entryId,
          spinnrWheel: wheelName,
          spinnrKind: kind,
          spinnrRemaining: remaining,
        });
      }),
    );
    this.applyConfig();
  }

  stop(): void {
    this.offs.splice(0).forEach((off) => off());
    this.client?.close();
    this.client = null;
  }

  get config(): StreamerbotConfig {
    return store.state.integrations.streamerbot;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.status, this.activity);
    return () => this.listeners.delete(fn);
  }

  /** Reconnect from scratch (e.g. after fixing the password). */
  reconnect(): void {
    this.configKey = "";
    this.applyConfig();
  }

  /** Fire the winner action with sample data, to test the Streamer.bot side. */
  async testWinner(): Promise<void> {
    const action = this.config.winnerAction.trim();
    if (!action) throw new Error("Set a winner action name first");
    await this.run(action, {
      spinnrWinner: "Test Winner",
      spinnrWinnerId: "test",
      spinnrWheel: store.wheel.name,
      spinnrKind: "win",
      spinnrRemaining: store.wheel.entries.filter((e) => e.enabled).length,
      spinnrTest: true,
    }, true);
  }

  private applyConfig(): void {
    const c = this.config;
    // Only the connection settings matter here; action names are read when used.
    const key = c.enabled ? JSON.stringify([c.host.trim(), c.port, c.password]) : "off";
    if (key === this.configKey) return;
    this.configKey = key;
    this.client?.close();
    this.client = null;
    if (!c.enabled) {
      this.setStatus({ state: "off" });
      return;
    }
    this.client = new StreamerbotClient({
      url: `ws://${c.host.trim() || "127.0.0.1"}:${c.port}/`,
      password: c.password,
      events: { General: ["Custom"] },
      onMessage: (m) => void this.onMessage(m),
      onStatus: (s) => this.setStatus(s),
    });
    this.client.connect();
  }

  /**
   * Run a Streamer.bot action. Spins skip it quietly while not connected (the status line already
   * says so); the test button (`manual`) reports it instead.
   */
  private async run(action: string, args: Record<string, unknown>, manual = false): Promise<void> {
    if (!this.client?.isReady) {
      if (manual) throw new Error(this.config.enabled ? "Streamer.bot isn't connected yet" : "Turn on Connect to Streamer.bot first");
      return;
    }
    try {
      await this.client.doAction(action, args);
      this.log(`Ran “${action}”${args.spinnrWinner ? ` (${args.spinnrWinner})` : ""}`, true);
    } catch (e) {
      this.log(`“${action}” failed: ${(e as Error).message}`, false);
    }
  }

  private async onMessage(msg: Record<string, unknown>): Promise<void> {
    const cmd = findCommand(msg);
    if (!cmd || !this.bus) return;
    const name = COMMANDS[String(cmd.spinnr).toLowerCase().replace(/[^a-z]/g, "")];
    if (!name) {
      this.log(`Unknown command “${cmd.spinnr}”`, false);
      return;
    }
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const wheel = str(cmd.wheel);
    let result: CommandResult;
    switch (name) {
      case "spin":
        result = await this.bus.exec("spin", { wheel });
        break;
      case "addEntry": {
        const label = str(cmd.label) ?? str(cmd.user) ?? "";
        const weight = Number(cmd.weight);
        result = await this.bus.exec("addEntry", {
          label, wheel,
          weight: Number.isFinite(weight) && weight > 0 ? weight : undefined,
          unique: cmd.unique === true || cmd.unique === "true",
        });
        break;
      }
      case "removeEntry":
        result = await this.bus.exec("removeEntry", { label: str(cmd.label) ?? str(cmd.user) ?? "", wheel });
        break;
      case "selectWheel":
        result = await this.bus.exec("selectWheel", { wheel: wheel ?? "" });
        break;
      case "restoreEntries":
        result = await this.bus.exec("restoreEntries", { wheel });
        break;
      default:
        return;
    }
    const detail = str(cmd.label) ?? str(cmd.user) ?? wheel ?? "";
    this.log(`${name}${detail ? ` ${detail}` : ""}${result.ok ? "" : `: ${result.error}`}`, result.ok);
  }

  private setStatus(s: SbStatus): void {
    this.status = s;
    this.emit();
  }

  private log(text: string, ok: boolean): void {
    this.activity = [{ at: Date.now(), text, ok }, ...this.activity].slice(0, 8);
    if (!ok) console.warn("[streamerbot]", text);
    this.emit();
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn(this.status, this.activity));
  }
}

export const streamerbot = new StreamerbotIntegration();
