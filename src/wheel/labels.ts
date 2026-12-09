import type { LabelFit } from "../core/types";

export interface LabelBox {
  /** Font size the label would use if it fit on one line. */
  baseSize: number;
  /** Smallest font size allowed before cutting with "…". */
  minSize: number;
  /** Radial room for the text. */
  maxWidth: number;
  /** Room across the slice (perpendicular to the text). */
  arcHeight: number;
}

export interface LabelLayout {
  size: number;
  lines: string[];
}

/** Width of `text` at `size`; text width is assumed to scale linearly with font size. */
export type Measure = (text: string, size: number) => number;

/** A label that is only slightly too long shrinks a little rather than wrapping. */
const SLIGHT_SHRINK = 0.85;
/** Two lines take this many line-heights of room across the slice. */
const TWO_LINE_HEIGHT = 1.7;
export const LINE_OFFSET = 0.56;

export function layoutLabel(text: string, box: LabelBox, fit: LabelFit, measure: Measure): LabelLayout {
  const { baseSize, minSize, maxWidth } = box;
  const width = measure(text, baseSize);
  if (width <= maxWidth) return { size: baseSize, lines: [text] };

  if (fit === "ellipsis") return { size: baseSize, lines: [ellipsize(text, baseSize, maxWidth, measure)] };

  const shrunk = fitSize([text], baseSize * (maxWidth / width), maxWidth, measure);
  const single = (): LabelLayout => {
    const size = Math.max(minSize, shrunk);
    return { size, lines: [ellipsize(text, size, maxWidth, measure)] };
  };
  if (fit === "shrink" || shrunk >= baseSize * SLIGHT_SHRINK) return single();

  const split = bestSplit(text, baseSize, measure);
  if (!split) return single();

  // Two lines have to share the slice's width, so they may start smaller than one line would.
  let size = fitSize(split, Math.min(baseSize, (box.arcHeight * 0.85) / TWO_LINE_HEIGHT), maxWidth, measure);
  // If wrapping doesn't buy a bigger font than one shrunk line, one line reads better.
  if (size <= shrunk) return single();
  size = Math.max(minSize, size);
  return { size, lines: split.map((l) => ellipsize(l, size, maxWidth, measure)) };
}

/**
 * Largest size (up to `size`) at which every line fits. Text width doesn't scale exactly with font
 * size (hinting, rounding, and it differs between browsers such as OBS's), so scale, re-measure,
 * and repeat rather than trusting one proportional guess.
 */
function fitSize(lines: string[], size: number, maxWidth: number, measure: Measure): number {
  for (let i = 0; i < 4; i++) {
    const widest = Math.max(...lines.map((l) => measure(l, size)));
    if (widest <= maxWidth) return size;
    size *= (maxWidth / widest) * 0.99;
  }
  return size;
}

/** Split at the space that makes the longer of the two lines as short as possible. */
export function bestSplit(text: string, size: number, measure: Measure): [string, string] | null {
  const words = text.trim().split(/\s+/);
  if (words.length < 2) return null;
  let best: [string, string] | null = null;
  let bestWidth = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const w = Math.max(measure(a, size), measure(b, size));
    if (w < bestWidth) { bestWidth = w; best = [a, b]; }
  }
  return best;
}

export function ellipsize(text: string, size: number, maxWidth: number, measure: Measure): string {
  if (measure(text, size) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const m = Math.ceil((lo + hi) / 2);
    if (measure(text.slice(0, m) + "…", size) <= maxWidth) lo = m;
    else hi = m - 1;
  }
  return lo === 0 ? "" : text.slice(0, lo).trimEnd() + "…";
}
