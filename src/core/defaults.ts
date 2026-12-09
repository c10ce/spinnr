import type { Entry, Wheel, WheelSettings } from "./types";
import { uid } from "./rng";

export function defaultSettings(): WheelSettings {
  return {
    spin: { durationSec: 6, durationJitter: 0.15, minTurns: 5, bounce: true },
    look: {
      theme: "vivid",
      sliceSizing: "weighted",
      background: "theme",
      chromaColor: "#00ff00",
      pointer: "triangle",
      pointerColor: "#ffffff",
      showLabels: true,
      labelFit: "wrap",
      fontFamily: "system-ui, 'Segoe UI', sans-serif",
    },
    sound: {
      masterVolume: 0.8,
      click: { kind: "builtin", name: "tick" },
      clickVolume: 0.7,
      clickPitchFollowsSpeed: true,
      spinStart: { kind: "builtin", name: "whoosh" },
      spinStartVolume: 0.5,
      winner: { kind: "builtin", name: "tada" },
      winnerVolume: 0.8,
      tts: false,
      ttsTemplate: "The winner is {name}!",
    },
    winner: { action: "ask", mode: "normal", confetti: true, eliminationDelaySec: 2 },
  };
}

export function makeEntry(label: string, weight = 1): Entry {
  return { id: uid(), label, weight, enabled: true };
}

export function makeWheel(name: string, labels: string[] = []): Wheel {
  const now = Date.now();
  return {
    id: uid(),
    name,
    entries: labels.map((l) => makeEntry(l)),
    settings: defaultSettings(),
    history: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Fill in any settings missing from saved/imported data so older saves keep
 * working as new settings are added.
 */
export function normalizeWheel(w: Partial<Wheel> & { name?: string }): Wheel {
  const d = defaultSettings();
  const s: Partial<WheelSettings> = w.settings ?? {};
  return {
    id: w.id ?? uid(),
    name: w.name ?? "Untitled wheel",
    entries: (w.entries ?? []).map((e) => ({
      ...e,
      id: e.id ?? uid(),
      label: String(e.label ?? ""),
      weight: Number.isFinite(e.weight) ? e.weight : 1,
      enabled: e.enabled ?? true,
    })),
    settings: {
      spin: { ...d.spin, ...s.spin },
      look: { ...d.look, ...s.look },
      sound: { ...d.sound, ...s.sound },
      winner: { ...d.winner, ...s.winner },
    },
    history: w.history ?? [],
    createdAt: w.createdAt ?? Date.now(),
    updatedAt: w.updatedAt ?? Date.now(),
  };
}

/** "New wheel", then "New wheel 2", "New wheel 3"… skipping names already taken (case-insensitive). */
export function uniqueName(base: string, taken: readonly string[]): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const name = `${base} ${i}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}
