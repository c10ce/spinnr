import { restoreStateFile } from "./core/persist";

// The store reads localStorage when its module loads, so bring the state file in first.
await restoreStateFile();
await import("./boot");
