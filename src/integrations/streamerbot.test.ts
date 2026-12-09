import { describe, expect, it, vi } from "vitest";

// streamerbot.ts imports the store, which touches localStorage/window at load.
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
vi.stubGlobal("window", { addEventListener: () => {}, setTimeout, clearTimeout });

const { authString } = await import("./streamerbotClient");
const { findCommand } = await import("./streamerbot");

describe("authString", () => {
  it("matches Streamer.bot's scheme (reference value from the Python helper)", async () => {
    expect(await authString("hunter2", "c2FsdA==", "Y2hhbGxlbmdl")).toBe("HbemcTRAK8GnBZpkRzKZdmk94xa5VYtjm6/uKbA1epI=");
  });
});

describe("findCommand", () => {
  const cmd = { spinnr: "addEntry", label: "Bob" };
  it("finds a command at the top level", () => expect(findCommand(cmd)).toEqual(cmd));
  it("finds it inside a General.Custom event's data (object or JSON string)", () => {
    expect(findCommand({ event: { source: "General", type: "Custom" }, data: cmd })).toEqual(cmd);
    expect(findCommand({ event: { source: "General", type: "Custom" }, data: JSON.stringify(cmd) })).toEqual(cmd);
    expect(findCommand({ data: { data: JSON.stringify(cmd) } })).toEqual(cmd);
  });
  it("finds it in a plain-text broadcast", () => expect(findCommand({ text: JSON.stringify(cmd) })).toEqual(cmd));
  it("ignores unrelated events", () => {
    expect(findCommand({ event: { source: "Twitch", type: "ChatMessage" }, data: { message: "hi" } })).toBeNull();
    expect(findCommand({ data: "not json" })).toBeNull();
  });
});
