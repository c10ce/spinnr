// Cryptographic randomness. The winner is picked here, before any animation
// runs; the wheel is then animated to land on it.

export type Rand = () => number;

/** Uniform float in [0, 1) with 53 bits of entropy from crypto.getRandomValues. */
export const randomFloat: Rand = () => {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return (a[0] * 2 ** 21 + (a[1] >>> 11)) / 2 ** 53;
};

export function pickWeighted<T>(
  items: readonly T[],
  weight: (item: T) => number,
  rand: Rand = randomFloat,
): T | undefined {
  let total = 0;
  for (const item of items) total += Math.max(0, weight(item));
  if (total <= 0) return undefined;
  let r = rand() * total;
  for (const item of items) {
    const w = Math.max(0, weight(item));
    if (r < w) return item;
    r -= w;
  }
  // Floating-point edge: fall back to the last item with weight.
  for (let i = items.length - 1; i >= 0; i--) if (weight(items[i]) > 0) return items[i];
  return undefined;
}

export function shuffle<T>(items: T[], rand: Rand = randomFloat): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function uid(): string {
  return crypto.randomUUID();
}
