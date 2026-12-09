import { describe, expect, it } from "vitest";
import { uniqueName } from "./defaults";
describe("uniqueName", () => {
  it("numbers new wheels past names already taken", () => {
    expect(uniqueName("New wheel", ["Finchmas 2026"])).toBe("New wheel");
    expect(uniqueName("New wheel", ["New wheel"])).toBe("New wheel 2");
    expect(uniqueName("New wheel", ["new wheel", "New wheel 2", "New wheel 4"])).toBe("New wheel 3");
  });
});
