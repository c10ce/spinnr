import { describe, expect, it } from "vitest";
import relayHtml from "../../site/t.html?raw";
import { ANALYTICS_AVAILABLE, EVENTS, RELAY_URL, sizeBucket } from "./analyticsEvents";

describe("analytics", () => {
  it("groups wheel sizes into ranges", () => {
    expect([1, 5, 6, 10, 11, 25, 26, 50, 51, 400].map(sizeBucket)).toEqual([
      "Wheel size: 1-5", "Wheel size: 1-5", "Wheel size: 6-10", "Wheel size: 6-10",
      "Wheel size: 11-25", "Wheel size: 11-25", "Wheel size: 26-50", "Wheel size: 26-50",
      "Wheel size: 51+", "Wheel size: 51+",
    ]);
  });

  it("the relay page forwards exactly the app's events", () => {
    const html = relayHtml;
    const listed = [...html.matchAll(/"((?:Spin|Wheel)[^"]*)"/g)].map((m) => m[1]);
    expect(new Set(listed)).toEqual(new Set(EVENTS));
    expect(html).toContain('data-site="QZWWJPTK"');
    expect(html).toContain('data-auto="false"');
  });

  it("is built out unless a relay URL is configured", () => {
    // Tests run without VITE_ANALYTICS_RELAY, like forks and local builds.
    expect(RELAY_URL).toBe("");
    expect(ANALYTICS_AVAILABLE).toBe(false);
  });
});
