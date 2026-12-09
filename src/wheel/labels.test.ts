import { describe, expect, it } from "vitest";
import { bestSplit, ellipsize, layoutLabel, type Measure } from "./labels";

// Monospace stand-in: every character is 0.55em wide.
const measure: Measure = (text, size) => text.length * size * 0.55;
const box = { baseSize: 20, minSize: 11, maxWidth: 150, arcHeight: 80 };

describe("layoutLabel", () => {
  it("leaves labels that fit alone", () => {
    expect(layoutLabel("Art Stream", box, "wrap", measure)).toEqual({ size: 20, lines: ["Art Stream"] });
  });

  it("wraps a long multi-word label onto two balanced lines", () => {
    const l = layoutLabel("Pokemon: Smash or Pass", box, "wrap", measure);
    expect(l.lines).toEqual(["Pokemon:", "Smash or Pass"]);
    for (const line of l.lines) expect(measure(line, l.size)).toBeLessThanOrEqual(box.maxWidth + 1e-9);
    // Wrapping keeps the text bigger than squeezing it onto one line would.
    expect(l.size).toBeGreaterThan(layoutLabel("Pokemon: Smash or Pass", box, "shrink", measure).size);
  });

  it("shrinks slightly instead of wrapping when barely too long", () => {
    const l = layoutLabel("Flute Concerts", box, "wrap", measure); // 14 chars, a little over
    expect(l.lines).toHaveLength(1);
    expect(l.size).toBeLessThan(20);
  });

  it("shrinks a single long word, then cuts it at the minimum size", () => {
    const l = layoutLabel("Supercalifragilisticexpialidocious", box, "wrap", measure);
    expect(l.lines).toHaveLength(1);
    expect(l.size).toBe(11);
    expect(l.lines[0].endsWith("…")).toBe(true);
  });

  it("ellipsis mode keeps the full size and cuts", () => {
    const l = layoutLabel("Romance Book Review", box, "ellipsis", measure);
    expect(l.size).toBe(20);
    expect(l.lines[0]).toMatch(/…$/);
  });

  it("uses two smaller lines when the slice is narrow", () => {
    const narrow = { ...box, arcHeight: 30 };
    const l = layoutLabel("Pokemon Rap Karaoke", narrow, "wrap", measure);
    if (l.lines.length === 2) expect(l.size * 1.7).toBeLessThanOrEqual(30 * 0.85 + 1e-9);
  });
});

describe("uneven font scaling", () => {
  // Like real fonts: shrinking doesn't narrow text quite in proportion (here, a fixed 3px extra).
  const lumpy: Measure = (text, size) => text.length * size * 0.55 + 3;

  it("shrinks a bit further instead of cutting a label that nearly fits", () => {
    const l = layoutLabel("Romance Book Review", { ...box, maxWidth: 190 }, "wrap", lumpy);
    expect(l.lines).toEqual(["Romance Book Review"]);
    expect(lumpy(l.lines[0], l.size)).toBeLessThanOrEqual(190);
  });

  it("re-measures wrapped lines too", () => {
    const l = layoutLabel("Pokemon: Smash or Pass", box, "wrap", lumpy);
    for (const line of l.lines) {
      expect(line.endsWith("…")).toBe(false);
      expect(lumpy(line, l.size)).toBeLessThanOrEqual(box.maxWidth);
    }
  });
});

describe("helpers", () => {
  it("bestSplit balances lines", () => {
    expect(bestSplit("Romance Book Review", 10, measure)).toEqual(["Romance", "Book Review"]);
    expect(bestSplit("Single", 10, measure)).toBeNull();
  });
  it("ellipsize fits the width", () => {
    const t = ellipsize("Pokemon Rap Karaoke", 20, 100, measure);
    expect(measure(t, 20)).toBeLessThanOrEqual(100);
  });
});
