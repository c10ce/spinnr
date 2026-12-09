export interface Theme {
  name: string;
  colors: string[];
  background: string;
}

export const THEMES: Record<string, Theme> = {
  vivid: {
    name: "Vivid",
    colors: ["#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#8338ec", "#fb5607"],
    background: "#14161f",
  },
  pastel: {
    name: "Pastel",
    colors: ["#ffadad", "#ffd6a5", "#fdffb6", "#caffbf", "#9bf6ff", "#a0c4ff", "#bdb2ff", "#ffc6ff"],
    background: "#2a2838",
  },
  neon: {
    name: "Neon",
    colors: ["#ff00a0", "#00f0ff", "#b6ff00", "#ff7a00", "#8f00ff"],
    background: "#07060d",
  },
  sunset: {
    name: "Sunset",
    colors: ["#f94144", "#f3722c", "#f8961e", "#f9c74f", "#e76f51", "#9d4edd"],
    background: "#1d1320",
  },
  ocean: {
    name: "Ocean",
    colors: ["#03045e", "#0077b6", "#00b4d8", "#48cae4", "#90e0ef", "#023e8a"],
    background: "#0a1626",
  },
  forest: {
    name: "Forest",
    colors: ["#2d6a4f", "#40916c", "#74c69d", "#b7e4c7", "#1b4332", "#95d5b2"],
    background: "#0f1a14",
  },
  christmas: {
    name: "Christmas",
    // Alternates reds, greens and warm accents so neighbouring slices never blend.
    colors: ["#c1121f", "#1b7a3e", "#f2c14e", "#8b0a1a", "#2f9e5b", "#f6efe0"],
    background: "#14100f",
  },
  winter: {
    name: "Winter",
    // Icy blues and frost whites, with a slate and lavender for contrast.
    colors: ["#1d4e89", "#dceefb", "#5fa8d3", "#3a4a63", "#bcd7ec", "#8e8cc9"],
    background: "#0b1420",
  },
  mono: {
    name: "Monochrome",
    colors: ["#f8f9fa", "#343a40", "#adb5bd", "#212529", "#dee2e6", "#495057"],
    background: "#111111",
  },
};

export function themeOf(key: string): Theme {
  return THEMES[key] ?? THEMES.vivid;
}

/** Black or white, whichever reads better on the given hex colour. */
export function textColorFor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#111111" : "#ffffff";
}
