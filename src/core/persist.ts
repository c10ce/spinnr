import { invoke } from "@tauri-apps/api/core";

/**
 * Durable storage for the desktop app. WebView2's localStorage has been wiped by reinstalls, so in
 * Tauri the state also lives in a JSON file in the app's data folder (with daily backups), and that
 * file is the source of truth at startup. In a plain browser, localStorage is all there is.
 */
export const STATE_KEY = "spinnr:state";
export const inTauri = "__TAURI_INTERNALS__" in window;

function savedAt(raw: string | null | undefined): number {
  if (!raw) return -1;
  try { return Number((JSON.parse(raw) as { savedAt?: number }).savedAt ?? 0); } catch { return -1; }
}

/** Before the store loads: copy the state file into localStorage if it's newer. */
export async function restoreStateFile(): Promise<void> {
  if (!inTauri) return;
  try {
    const file = await invoke<string | null>("state_load");
    const local = localStorage.getItem(STATE_KEY);
    if (file && savedAt(file) >= savedAt(local)) localStorage.setItem(STATE_KEY, file);
  } catch (e) {
    console.error("Could not read the state file", e);
  }
}

export function writeStateFile(json: string): void {
  if (!inTauri) return;
  invoke("state_save", { json }).catch((e) => console.error("Could not write the state file", e));
}
