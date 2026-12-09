import { describe, expect, it } from "vitest";
import { computeSlices, planSpin, rotationAt, sliceIndexAt, TAU } from "./geometry";
import { pickWeighted } from "../core/rng";
import { parseCsv, parseLines, formatLines } from "../core/parse";
import type { Entry, SpinSettings } from "../core/types";

const entry = (label: string, weight = 1, enabled = true): Entry => ({ id: label, label, weight, enabled });

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}

const spin: SpinSettings = { durationSec: 5, durationJitter: 0.2, minTurns: 5, bounce: true };

describe("slices", () => {
  it("skips disabled, zero-weight and blank entries", () => {
    const s = computeSlices([entry("a"), entry("b", 0), entry("c", 1, false), entry("  "), entry("d")], "weighted");
    expect(s.map((x) => x.entry.label)).toEqual(["a", "d"]);
  });

  it("sizes by weight or equally", () => {
    const es = [entry("a", 1), entry("b", 3)];
    const w = computeSlices(es, "weighted");
    expect(w[1].end - w[1].start).toBeCloseTo((TAU * 3) / 4);
    const e = computeSlices(es, "equal");
    expect(e[1].end - e[1].start).toBeCloseTo(TAU / 2);
  });
});

describe("planSpin", () => {
  it("always lands on the chosen slice, from any start rotation", () => {
    const rand = seeded(42);
    for (const sizing of ["weighted", "equal"] as const) {
      const slices = computeSlices(
        Array.from({ length: 37 }, (_, i) => entry(`e${i}`, 1 + (i % 4))),
        sizing,
      );
      let rot = 0;
      for (let i = 0; i < 2000; i++) {
        const target = Math.floor(rand() * slices.length);
        const plan = planSpin(rot, slices[target], spin, rand);
        expect(plan.to).toBeGreaterThan(rot);
        expect(sliceIndexAt(plan.to, slices)).toBe(target);
        expect(rotationAt(plan, 1)).toBeCloseTo(plan.to);
        expect(rotationAt(plan, 0)).toBeCloseTo(rot);
        rot = plan.to % TAU;
      }
    }
  });

  it("never goes backwards before the overshoot peak", () => {
    const slices = computeSlices([entry("a"), entry("b"), entry("c")], "equal");
    const plan = planSpin(1.234, slices[1], spin, seeded(7));
    let prev = -Infinity;
    for (let t = 0; t <= 0.88; t += 0.01) {
      const r = rotationAt(plan, t);
      expect(r).toBeGreaterThanOrEqual(prev);
      prev = r;
    }
  });
});

describe("pickWeighted", () => {
  it("follows weights", () => {
    const rand = seeded(1);
    const counts = { a: 0, b: 0 };
    for (let i = 0; i < 40000; i++) counts[pickWeighted(["a", "b"] as const, (x) => (x === "a" ? 1 : 3), rand)!]++;
    expect(counts.b / counts.a).toBeGreaterThan(2.8);
    expect(counts.b / counts.a).toBeLessThan(3.2);
  });

  it("returns undefined when nothing has weight", () => {
    expect(pickWeighted([1, 2], () => 0)).toBeUndefined();
  });
});

describe("parse", () => {
  it("reads weight suffixes and round-trips", () => {
    const parsed = parseLines("Bob *3\n\n  Alice  \nCarol × 2.5\n*4");
    expect(parsed).toEqual([
      { label: "Bob", weight: 3 },
      { label: "Alice", weight: 1 },
      { label: "Carol", weight: 2.5 },
      { label: "*4", weight: 1 },
    ]);
    expect(parseLines(formatLines(parsed))).toEqual(parsed);
  });

  it("reads CSV with header and quotes", () => {
    expect(parseCsv('name,weight\n"Smith, J",2\nBob\n')).toEqual([
      { label: "Smith, J", weight: 2 },
      { label: "Bob", weight: 1 },
    ]);
  });
});
