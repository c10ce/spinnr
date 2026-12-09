import type { Bus } from "../core/bus";
import type { Integration } from "./index";
import type { Wheel } from "../core/types";
import type { OverlayMessage, OverlayWheel } from "../overlay/protocol";
import { store } from "../core/store";
import { loadAssetBlob } from "../core/assets";

/** True inside the Tauri desktop app (false in a plain browser tab). */
export { inTauri } from "../core/persist";
import { inTauri } from "../core/persist";

async function publish(message: OverlayMessage, key?: string): Promise<void> {
  if (!inTauri) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("overlay_publish", { key: key ?? null, message: JSON.stringify(message) });
}

export interface OverlayInfo {
  url: string;
  error: string | null;
}

export async function overlayInfo(): Promise<OverlayInfo | null> {
  if (!inTauri) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<OverlayInfo>("overlay_info");
}

function snapshot(w: Wheel): OverlayWheel {
  return { id: w.id, name: w.name, entries: w.entries, look: w.settings.look, sound: w.settings.sound };
}

function referencedAssets(w: Wheel): string[] {
  const ids = new Set<string>();
  const { look, sound } = w.settings;
  if (look.centerImageId) ids.add(look.centerImageId);
  for (const ref of [sound.click, sound.spinStart, sound.winner]) if (ref.kind === "asset") ids.add(ref.assetId);
  for (const e of w.entries) {
    if (e.imageId) ids.add(e.imageId);
    if (e.winSound?.kind === "asset") ids.add(e.winSound.assetId);
  }
  return [...ids];
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Mirrors the active wheel to OBS overlays: state on every change, the exact
 * spin plan on each spin, and the winner banner.
 */
export function overlayBridge(getRotation: () => number): Integration {
  const sentAssets = new Set<string>();
  const offs: (() => void)[] = [];
  let timer: number | undefined;

  const sendAssets = (w: Wheel) => {
    for (const id of referencedAssets(w)) {
      if (sentAssets.has(id)) continue;
      sentAssets.add(id);
      void loadAssetBlob(id).then(async (blob) => {
        if (blob) await publish({ type: "asset", id, dataUrl: await blobToDataUrl(blob) }, `asset:${id}`);
      });
    }
  };

  const sendState = () => {
    clearTimeout(timer);
    const w = store.wheel;
    sendAssets(w);
    void publish({ type: "state", wheel: snapshot(w), rotation: getRotation(), options: store.state.overlay, build: __BUILD_ID__ }, "state");
  };

  return {
    id: "overlay",
    name: "OBS overlay",
    start(bus: Bus) {
      if (!inTauri) return;
      offs.push(
        store.subscribe(() => {
          clearTimeout(timer);
          timer = window.setTimeout(sendState, 150);
        }),
        bus.on("spin:start", () => void publish({ type: "banner", banner: null }, "banner")),
        bus.on("spin:planned", ({ plan, targetId }) => {
          const w = store.wheel;
          sendAssets(w);
          void publish({ type: "spin", wheel: snapshot(w), plan, targetId });
        }),
        bus.on("spin:end", ({ winner, kind }) => {
          if (kind === "win") void publish({ type: "banner", banner: { label: winner.label } }, "banner");
          else {
            const remaining = store.wheel.entries.filter((e) => e.enabled).length;
            void publish({ type: "eliminated", label: winner.label, remaining });
          }
          // Resting rotation changed; refresh state once the spin has settled.
          timer = window.setTimeout(sendState, 50);
        }),
        bus.on("winner:dismissed", () => void publish({ type: "banner", banner: null }, "banner")),
      );
      sendState();
    },
    stop() {
      offs.splice(0).forEach((off) => off());
    },
  };
}
