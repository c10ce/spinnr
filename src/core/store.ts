import type { AppState, OverlayOptions, StreamerbotConfig, Wheel } from "./types";
import { makeWheel, normalizeWheel } from "./defaults";

import { STATE_KEY as KEY, writeStateFile } from "./persist";
import { migrateState, STATE_VERSION } from "./migrate";
const UNDO_LIMIT = 50;

export interface MutateOptions {
  /** Record an undo snapshot before applying (default true). */
  undo?: boolean;
  /**
   * Structural changes (entries added/removed/reordered, wheel switched)
   * rebuild the side panel. Non-structural ones (typing a label) only redraw
   * the wheel, so inputs keep focus.
   */
  structural?: boolean;
}

export function defaultStreamerbot(): StreamerbotConfig {
  return {
    enabled: false,
    host: "127.0.0.1",
    port: 8080,
    password: "",
    winnerAction: "Spinnr Winner",
    eliminatedAction: "",
    spinStartAction: "",
  };
}

export function defaultOverlay(): OverlayOptions {
  // Earlier versions kept these as URL-builder options under their own key.
  let old: Partial<{ sound: boolean; banner: OverlayOptions["banner"]; hide: number; idleHide: boolean }> = {};
  try { old = JSON.parse(localStorage.getItem("spinnr:overlay-url-opts") ?? "{}"); } catch { /* ignore */ }
  return {
    sound: old.sound ?? false,
    banner: old.banner ?? "bottom",
    hideAfterSec: old.hide ?? 0,
    idleHide: old.idleHide ?? false,
  };
}

export type ChangeListener = (structural: boolean) => void;

function initialState(): AppState {
  const wheel = makeWheel("My first wheel", [
    "Pizza", "Tacos", "Sushi", "Burgers", "Curry", "Ramen", "Salad", "Pasta",
  ]);
  return { version: STATE_VERSION, activeWheelId: wheel.id, wheels: [wheel], ui: { panelOpen: true, tab: "entries", muted: false },
    integrations: { streamerbot: defaultStreamerbot() },
    overlay: defaultOverlay(),
    privacy: { analytics: "ask" },
  };
}

/**
 * Set when saved data exists but couldn't be read (corrupt, or from a newer Spinnr). Saving is then
 * switched off so the starter wheel never overwrites it.
 */
export let loadProblem: string | null = null;

function load(): AppState {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    if (!raw) return initialState();
    const parsed = migrateState(JSON.parse(raw)) as unknown as AppState;
    if (!Array.isArray(parsed.wheels) || parsed.wheels.length === 0) {
      return initialState();
    }
    parsed.wheels = parsed.wheels.map(normalizeWheel);
    if (!parsed.wheels.some((w) => w.id === parsed.activeWheelId)) {
      parsed.activeWheelId = parsed.wheels[0].id;
    }
    parsed.ui = { ...{ panelOpen: true, tab: "entries" as const, muted: false }, ...(parsed.ui as Partial<AppState["ui"]>) };
    parsed.integrations = {
      streamerbot: { ...defaultStreamerbot(), ...parsed.integrations?.streamerbot },
    };
    parsed.overlay = { ...defaultOverlay(), ...parsed.overlay };
    parsed.privacy = { ...{ analytics: "ask" as const }, ...(parsed.privacy as Partial<AppState["privacy"]>) };
    return parsed;
  } catch (e) {
    console.error("Could not load saved state", e);
    if (raw) loadProblem = e instanceof Error ? e.message : String(e);
    return initialState();
  }
}

export class Store {
  state: AppState = load();
  private listeners = new Set<ChangeListener>();
  private undoStack: string[] = [];
  private saveTimer: number | undefined;
  private lastSmallEdit = 0;

  get wheel(): Wheel {
    return this.state.wheels.find((w) => w.id === this.state.activeWheelId) ?? this.state.wheels[0];
  }

  /** Find a wheel by id or (case-insensitive) name. */
  findWheel(ref: string | undefined): Wheel | undefined {
    if (!ref) return this.wheel;
    const lower = ref.toLowerCase();
    return this.state.wheels.find((w) => w.id === ref || w.name.toLowerCase() === lower);
  }

  subscribe(fn: ChangeListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  mutate(fn: (s: AppState) => void, opts: MutateOptions = {}): void {
    const structural = opts.structural ?? true;
    // Bursts of small edits (typing, dragging a slider) share one undo step.
    const now = Date.now();
    const coalesce = !structural && now - this.lastSmallEdit < 1000;
    this.lastSmallEdit = structural ? 0 : now;
    if (opts.undo !== false && !coalesce) {
      this.undoStack.push(JSON.stringify(this.state.wheels));
      if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift();
    }
    fn(this.state);
    this.wheel.updatedAt = Date.now();
    this.changed(structural);
  }

  /** Change integration settings: no undo snapshot, no panel rebuild. */
  setIntegrations(fn: (i: AppState["integrations"]) => void): void {
    fn(this.state.integrations);
    this.changed(false);
  }

  /** Change OBS overlay options: no undo snapshot, no panel rebuild. */
  setPrivacy(fn: (p: AppState["privacy"]) => void): void {
    fn(this.state.privacy);
    this.changed(true);
  }

  setOverlay(fn: (o: OverlayOptions) => void): void {
    fn(this.state.overlay);
    this.changed(false);
  }

  /** Mutate UI-only state: no undo snapshot. */
  setUi(fn: (ui: AppState["ui"]) => void): void {
    fn(this.state.ui);
    this.changed(true);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  undo(): void {
    const snap = this.undoStack.pop();
    if (!snap) return;
    this.state.wheels = JSON.parse(snap);
    if (!this.state.wheels.some((w) => w.id === this.state.activeWheelId)) {
      this.state.activeWheelId = this.state.wheels[0].id;
    }
    this.changed(true);
  }

  private changed(structural: boolean): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), 250);
    this.listeners.forEach((fn) => fn(structural));
  }

  save(): void {
    if (loadProblem) return; // never overwrite saved data we couldn't read
    try {
      this.state.savedAt = Date.now();
      const json = JSON.stringify(this.state);
      localStorage.setItem(KEY, json);
      writeStateFile(json);
    } catch (e) {
      console.error("Save failed", e);
    }
  }
}

export const store = new Store();
window.addEventListener("beforeunload", () => store.save());
