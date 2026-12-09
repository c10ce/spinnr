/**
 * Format versions for everything Spinnr writes to disk, and the steps that upgrade older data.
 *
 * To change a format: bump its version, add a step keyed by the version it upgrades *from*,
 * and keep the step forever so old files and exports still load.
 */

/** The saved app state (localStorage and state.json). */
export const STATE_VERSION = 1;
/** A single exported wheel (.spinnr.json). */
export const WHEEL_EXPORT_VERSION = 1;
export const WHEEL_EXPORT_FORMAT = "spinnr-wheel";

type Json = Record<string, unknown>;
type Step = (data: Json) => Json;

/** stateSteps[n] upgrades a version-n state to version n+1. */
const stateSteps: Record<number, Step> = {};
/** wheelSteps[n] upgrades a version-n wheel to version n+1. */
const wheelSteps: Record<number, Step> = {};

export class TooNewError extends Error {
  constructor(what: string, public version: number, public supported: number) {
    super(`This ${what} was made by a newer Spinnr (format ${version}; this version reads up to ${supported}). Update Spinnr to open it.`);
  }
}

function upgrade(data: Json, from: number, to: number, steps: Record<number, Step>, what: string): Json {
  if (!Number.isInteger(from) || from < 1) throw new Error(`Unknown ${what} format`);
  if (from > to) throw new TooNewError(what, from, to);
  let out = data;
  for (let v = from; v < to; v++) {
    const step = steps[v];
    if (!step) throw new Error(`No upgrade from ${what} format ${v}`);
    out = step(out);
  }
  return out;
}

/** Bring saved state up to the current version. Throws TooNewError for state from a newer app. */
export function migrateState(data: Json): Json {
  const out = upgrade(data, Number(data.version ?? 1), STATE_VERSION, stateSteps, "saved state");
  return { ...out, version: STATE_VERSION };
}

/** Wrap a wheel for export with its format and version. */
export function wrapWheelExport(wheel: unknown): Json {
  return { format: WHEEL_EXPORT_FORMAT, version: WHEEL_EXPORT_VERSION, exportedAt: new Date().toISOString(), wheel };
}

/**
 * Read an exported wheel: the versioned envelope, or a bare wheel from before exports were
 * versioned (treated as version 1). Returns the wheel object, upgraded to the current format.
 */
export function unwrapWheelExport(data: Json): Json {
  if (data.format === WHEEL_EXPORT_FORMAT) {
    const wheel = data.wheel;
    if (!wheel || typeof wheel !== "object") throw new Error("Missing wheel");
    return upgrade(wheel as Json, Number(data.version), WHEEL_EXPORT_VERSION, wheelSteps, "wheel export");
  }
  if (Array.isArray(data.entries)) return upgrade(data, 1, WHEEL_EXPORT_VERSION, wheelSteps, "wheel export");
  throw new Error("Not a Spinnr wheel");
}
