import type { Entry, SliceSizing, SpinSettings } from "../core/types";
import type { Rand } from "../core/rng";

// Angles are radians, clockwise (canvas convention). A slice's start/end are
// in wheel-local space; on screen, local angle `a` sits at `a + rotation`.
// The pointer is at the top of the wheel: screen angle -PI/2.

export const TAU = Math.PI * 2;
export const POINTER_ANGLE = -Math.PI / 2;

export interface Slice {
  entry: Entry;
  start: number;
  end: number;
}

export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function activeEntries(entries: readonly Entry[]): Entry[] {
  return entries.filter((e) => e.enabled && e.weight > 0 && e.label.trim() !== "");
}

export function computeSlices(entries: readonly Entry[], sizing: SliceSizing): Slice[] {
  const active = activeEntries(entries);
  if (active.length === 0) return [];
  const sizes = active.map((e) => (sizing === "weighted" ? e.weight : 1));
  const total = sizes.reduce((a, b) => a + b, 0);
  const slices: Slice[] = [];
  let at = 0;
  active.forEach((entry, i) => {
    const span = (sizes[i] / total) * TAU;
    slices.push({ entry, start: at, end: at + span });
    at += span;
  });
  slices[slices.length - 1].end = TAU; // close any float gap
  return slices;
}

/** Index of the slice under the pointer at a given rotation. */
export function sliceIndexAt(rotation: number, slices: readonly Slice[]): number {
  if (slices.length === 0) return -1;
  const local = mod(POINTER_ANGLE - rotation, TAU);
  for (let i = 0; i < slices.length; i++) {
    if (local >= slices[i].start && local < slices[i].end) return i;
  }
  return slices.length - 1;
}

export interface SpinPlan {
  from: number;
  /** Final resting rotation: puts the winner under the pointer. */
  to: number;
  /** Extra angle past `to` before settling back (0 = no bounce). */
  overshoot: number;
  durationMs: number;
}

export function planSpin(
  current: number,
  target: Slice,
  settings: SpinSettings,
  rand: Rand,
): SpinPlan {
  const span = target.end - target.start;
  // Land somewhere inside the slice, away from the edges so it's unambiguous.
  const local = target.start + span * (0.15 + 0.7 * rand());
  const delta = mod(POINTER_ANGLE - local - current, TAU);
  const turns = Math.max(1, Math.round(settings.minTurns + rand() * 2));
  const to = current + turns * TAU + delta;
  const jitter = 1 + (rand() * 2 - 1) * Math.min(1, Math.max(0, settings.durationJitter));
  const durationMs = Math.max(500, settings.durationSec * 1000 * jitter);
  // Overshoot stays small and never more than half a slice's width away.
  const overshoot = settings.bounce ? Math.min(0.12, span * 0.45) * (0.5 + rand() * 0.5) : 0;
  return { from: current, to, overshoot, durationMs };
}

const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/** Rotation at progress t in [0, 1]. */
export function rotationAt(plan: SpinPlan, t: number): number {
  const p = Math.min(1, Math.max(0, t));
  if (plan.overshoot === 0) return plan.from + (plan.to - plan.from) * easeOutQuart(p);
  const split = 0.88;
  const peak = plan.to + plan.overshoot;
  if (p < split) return plan.from + (peak - plan.from) * easeOutQuart(p / split);
  return peak - plan.overshoot * easeInOutSine((p - split) / (1 - split));
}
