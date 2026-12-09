import { describe, expect, it } from "vitest";
import { migrateState, TooNewError, unwrapWheelExport, wrapWheelExport, STATE_VERSION, WHEEL_EXPORT_VERSION } from "./migrate";

describe("format versions", () => {
  it("keeps current state and stamps the version", () => {
    expect(migrateState({ version: 1, wheels: [] }).version).toBe(STATE_VERSION);
    expect(migrateState({ wheels: [] }).version).toBe(STATE_VERSION); // unversioned = 1
  });

  it("refuses state from a newer app instead of discarding it", () => {
    expect(() => migrateState({ version: STATE_VERSION + 1, wheels: [] })).toThrow(TooNewError);
  });

  it("round-trips a wheel export with its format and version", () => {
    const wheel = { name: "Finchmas 2026", entries: [{ label: "Art Stream" }] };
    const out = wrapWheelExport(wheel);
    expect(out).toMatchObject({ format: "spinnr-wheel", version: WHEEL_EXPORT_VERSION });
    expect(unwrapWheelExport(JSON.parse(JSON.stringify(out)))).toEqual(wheel);
  });

  it("still reads exports from before they were versioned", () => {
    const bare = { name: "Old", entries: [] };
    expect(unwrapWheelExport(bare)).toEqual(bare);
  });

  it("rejects newer exports and non-wheels", () => {
    expect(() => unwrapWheelExport({ format: "spinnr-wheel", version: 99, wheel: { entries: [] } })).toThrow(TooNewError);
    expect(() => unwrapWheelExport({ hello: "world" })).toThrow();
  });
});
