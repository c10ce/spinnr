// Messages from the app to OBS overlays, relayed by the Rust server
// (src-tauri/src/overlay.rs). Messages sent with a `key` are sticky: the
// server replays the latest one per key to overlays that connect later.

import type { Entry, LookSettings, OverlayOptions, SoundSettings } from "../core/types";
import type { SpinPlan } from "../wheel/geometry";

export interface OverlayWheel {
  id: string;
  name: string;
  entries: Entry[];
  look: LookSettings;
  sound: SoundSettings;
}

export type OverlayMessage =
  /** Current wheel and its resting rotation. Key "state". */
  | { type: "state"; wheel: OverlayWheel; rotation: number; options: OverlayOptions; build?: string }
  /** An image or sound the wheel references. Key "asset:<id>". */
  | { type: "asset"; id: string; dataUrl: string }
  /** Replay this spin. Carries the entries it was planned against. */
  | { type: "spin"; wheel: OverlayWheel; plan: SpinPlan; targetId: string }
  /** Winner banner, or null to hide it. Key "banner". */
  | { type: "banner"; banner: { label: string } | null }
  /** Elimination round: flash "X is out" briefly. */
  | { type: "eliminated"; label: string; remaining: number };

export const OVERLAY_DEFAULT_PORT = 4777;
