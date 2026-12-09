// The command/event bus is the seam for integrations. The UI and any future
// integration (Streamer.bot WebSocket, OBS overlay server, chat commands,
// global hotkeys) talk to the app only through these typed messages.

import type { SpinPlan } from "../wheel/geometry";

export interface Commands {
  /** Spin the active wheel, or the named/identified wheel (it becomes active). */
  spin: { wheel?: string };
  /** unique: skip if an entry with this label (any case) is already on the wheel. */
  addEntry: { label: string; weight?: number; wheel?: string; unique?: boolean };
  removeEntry: { label: string; wheel?: string };
  selectWheel: { wheel: string };
  /** Re-enable all removed/eliminated entries. */
  restoreEntries: { wheel?: string };
}

export interface WinnerInfo {
  entryId: string;
  label: string;
}

export interface Events {
  "spin:start": { wheelId: string; wheelName: string };
  /** The exact spin about to play, so mirrors can replay it frame-for-frame. */
  "spin:planned": { wheelId: string; plan: SpinPlan; targetId: string };
  /** The winner popup in the app was closed. */
  "winner:dismissed": { wheelId: string };
  "spin:end": { wheelId: string; wheelName: string; winner: WinnerInfo; kind: "win" | "eliminated" };
  "wheel:selected": { wheelId: string; wheelName: string };
  "entries:changed": { wheelId: string; count: number };
}

export interface CommandResult {
  ok: boolean;
  error?: string;
}

type Handler<P> = (payload: P) => CommandResult | Promise<CommandResult>;
type Listener<P> = (payload: P) => void;

export class Bus {
  private handlers = new Map<keyof Commands, Handler<never>>();
  private listeners = new Map<keyof Events, Set<Listener<never>>>();

  handle<K extends keyof Commands>(cmd: K, handler: Handler<Commands[K]>): void {
    this.handlers.set(cmd, handler as Handler<never>);
  }

  async exec<K extends keyof Commands>(cmd: K, payload: Commands[K]): Promise<CommandResult> {
    const h = this.handlers.get(cmd) as Handler<Commands[K]> | undefined;
    if (!h) return { ok: false, error: `No handler for ${cmd}` };
    try {
      return await h(payload);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  on<K extends keyof Events>(event: K, fn: Listener<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(fn as Listener<never>);
    return () => set!.delete(fn as Listener<never>);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    this.listeners.get(event)?.forEach((fn) => (fn as Listener<Events[K]>)(payload));
  }
}

export const bus = new Bus();
