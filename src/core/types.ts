// Data model. Everything here is plain JSON so it can be saved, exported,
// and sent over the wire to integrations (Streamer.bot etc.) unchanged.

export type BuiltinSound =
  | "tick"
  | "wood"
  | "pop"
  | "blip"
  | "fanfare"
  | "chime"
  | "tada"
  | "whoosh";

export type SoundRef =
  | { kind: "none" }
  | { kind: "builtin"; name: BuiltinSound }
  | { kind: "asset"; assetId: string; name: string };

export interface Entry {
  id: string;
  label: string;
  /** Relative chance of winning. 1 = normal, 3 = three times as likely. */
  weight: number;
  /** Disabled entries stay in the list but are off the wheel (removed winners, eliminated). */
  enabled: boolean;
  color?: string;
  imageId?: string;
  /** Show only the image on the wheel; the label is still used everywhere else. */
  imageOnly?: boolean;
  /** Played instead of the wheel's winner sound when this entry wins. */
  winSound?: SoundRef;
}

export interface SpinSettings {
  durationSec: number;
  /** 0..1: how much the duration varies spin to spin. */
  durationJitter: number;
  minTurns: number;
  /** Overshoot slightly past the target and drift back. */
  bounce: boolean;
}

export type SliceSizing = "weighted" | "equal";
export type BackgroundMode = "theme" | "transparent" | "chroma";
export type PointerStyle = "triangle" | "arrow" | "pin";

export interface LookSettings {
  theme: string;
  sliceSizing: SliceSizing;
  background: BackgroundMode;
  chromaColor: string;
  pointer: PointerStyle;
  pointerColor: string;
  centerImageId?: string;
  showLabels: boolean;
  /** How labels too long for their slice are fitted. */
  labelFit: LabelFit;
  fontFamily: string;
}

export type LabelFit = "wrap" | "shrink" | "ellipsis";

export interface SoundSettings {
  masterVolume: number;
  click: SoundRef;
  clickVolume: number;
  clickPitchFollowsSpeed: boolean;
  spinStart: SoundRef;
  spinStartVolume: number;
  winner: SoundRef;
  winnerVolume: number;
  tts: boolean;
  /** {name} is replaced with the winner's label. */
  ttsTemplate: string;
}

export type WinnerAction = "ask" | "keep" | "remove";
export type WheelMode = "normal" | "elimination";

export interface WinnerSettings {
  action: WinnerAction;
  mode: WheelMode;
  confetti: boolean;
  eliminationDelaySec: number;
}

export interface WheelSettings {
  spin: SpinSettings;
  look: LookSettings;
  sound: SoundSettings;
  winner: WinnerSettings;
}

export interface HistoryItem {
  at: number;
  entryId: string;
  label: string;
  /** "win" for a normal spin, "eliminated" for elimination rounds. */
  kind: "win" | "eliminated";
}

export interface Wheel {
  id: string;
  name: string;
  entries: Entry[];
  settings: WheelSettings;
  history: HistoryItem[];
  createdAt: number;
  updatedAt: number;
}

export type PanelTab = "entries" | "settings" | "history";

export interface StreamerbotConfig {
  enabled: boolean;
  host: string;
  port: number;
  /** Streamer.bot WebSocket server password; empty when auth is off. Stored locally. */
  password: string;
  /** Action run on every win, with spinnrWinner / spinnrWheel / ... arguments. Empty = none. */
  winnerAction: string;
  /** Action run when each elimination round knocks someone out. Empty = none. */
  eliminatedAction: string;
  /** Action run when a spin starts. Empty = none. */
  spinStartAction: string;
}

/** How OBS overlays look and behave. Overlays pick these up live; URL params override per source. */
export interface OverlayOptions {
  sound: boolean;
  banner: "bottom" | "center" | "top";
  /** Seconds before the banner hides on its own; 0 = when the winner popup closes in the app. */
  hideAfterSec: number;
  idleHide: boolean;
}

export interface AppState {
  /** When this state was last saved (ms since epoch); picks the newer of the file and localStorage. */
  savedAt?: number;
  version: 1;
  activeWheelId: string;
  wheels: Wheel[];
  ui: { panelOpen: boolean; tab: PanelTab; muted: boolean };
  integrations: { streamerbot: StreamerbotConfig };
  overlay: OverlayOptions;
  /** "ask" until the user chooses; nothing is sent unless it's "on". */
  privacy: { analytics: AnalyticsChoice };
}

export type AnalyticsChoice = "ask" | "on" | "off";
