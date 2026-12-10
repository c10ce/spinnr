/** What analytics may send. Kept free of browser code so it can be unit-tested. */

/**
 * The relay page stats go through, set at build time with VITE_ANALYTICS_RELAY (a GitHub
 * repository variable for official builds, or .env.local). Empty means stats are built out:
 * forks and local builds never report into the official Fathom site.
 */
export const RELAY_URL: string = relayUrl(import.meta.env.VITE_ANALYTICS_RELAY);
// The browser demo never has stats: there's no relay page to go through, and no opt-in card.
export const ANALYTICS_AVAILABLE = RELAY_URL !== "" && !__WEB_DEMO__;

/** The configured relay, or "" (stats off) unless it's a full https:// page URL. */
export function relayUrl(raw: string | undefined): string {
  const url = (raw ?? "").trim();
  return /^https:\/\/[^/]+\/./.test(url) ? url : "";
}

/** Keep in step with EVENTS in site/t.html. */
export const EVENTS = [
  "Spin", "Wheel created",
  "Wheel size: 1-5", "Wheel size: 6-10", "Wheel size: 11-25", "Wheel size: 26-50", "Wheel size: 51+",
] as const;
export type AnalyticsEvent = (typeof EVENTS)[number];

/** Shown in Settings and the first-run card: exactly what gets sent. */
export const WHAT_IS_SENT = [
  "That the app was opened, and its version number",
  "That a spin happened, and the wheel's size as a range (like 6–10 entries)",
  "That a wheel was created",
];

export function sizeBucket(n: number): AnalyticsEvent {
  if (n <= 5) return "Wheel size: 1-5";
  if (n <= 10) return "Wheel size: 6-10";
  if (n <= 25) return "Wheel size: 11-25";
  if (n <= 50) return "Wheel size: 26-50";
  return "Wheel size: 51+";
}
