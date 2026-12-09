// OBS browser-source page: just the wheel and a winner banner, mirroring the
// desktop app over the local WebSocket. Options come from the app's
// Settings → OBS overlay, live. URL params override them for one source:
//   sound=1|0        play the wheel's sounds here (so OBS can capture them)
//   banner=bottom    banner position: bottom | center | top
//   hide=8           hide the banner after N seconds (0: when closed in the app)
//   idle=hide|show   only show the wheel while it's in use
//   ws=4777          WebSocket port (only needed in dev; defaults to this page's host)

import type { OverlayOptions, Wheel } from "../core/types";
import type { OverlayMessage, OverlayWheel } from "./protocol";
import { normalizeWheel } from "../core/defaults";
import { setAssetSource } from "../core/assets";
import { audio } from "../audio/audio";
import { WheelView } from "../wheel/WheelView";

const params = new URLSearchParams(location.search);
const wsUrl = params.get("ws") ? `ws://127.0.0.1:${params.get("ws")}/ws` : `ws://${location.host}/ws`;

/** Only the options given in the URL; these win over the app's settings. */
const urlOverrides: Partial<OverlayOptions> = {};
if (params.has("sound")) urlOverrides.sound = params.get("sound") === "1";
const b = params.get("banner");
if (b === "bottom" || b === "center" || b === "top") urlOverrides.banner = b;
if (params.has("hide")) urlOverrides.hideAfterSec = Math.max(0, Number(params.get("hide")) || 0);
if (params.has("idle")) urlOverrides.idleHide = params.get("idle") === "hide";

let opts: OverlayOptions = { sound: false, banner: "bottom", hideAfterSec: 0, idleHide: false, ...urlOverrides };
const IDLE_FADE_DELAY_MS = 4000;

// ---- assets arrive over the socket ----------------------------------------
const assets = new Map<string, Blob>();
const waiting = new Map<string, ((b: Blob) => void)[]>();
setAssetSource((id) => {
  const have = assets.get(id);
  if (have) return Promise.resolve(have);
  return new Promise((resolve) => waiting.set(id, [...(waiting.get(id) ?? []), resolve]));
});
async function addAsset(id: string, dataUrl: string): Promise<void> {
  const blob = await (await fetch(dataUrl)).blob();
  assets.set(id, blob);
  waiting.get(id)?.forEach((fn) => fn(blob));
  waiting.delete(id);
}

// ---- DOM -------------------------------------------------------------------
const root = document.getElementById("overlay")!;
const view = new WheelView(normalizeWheel({}));

const stage = document.createElement("div");
stage.className = "stage";
stage.append(view.canvas);

const banner = document.createElement("div");
banner.innerHTML = `<div class="banner-inner"><div class="banner-kicker"></div><div class="banner-label"></div></div>`;
const kicker = banner.querySelector<HTMLElement>(".banner-kicker")!;
const label = banner.querySelector<HTMLElement>(".banner-label")!;

root.append(stage, banner);

function applyOptions(next: OverlayOptions): void {
  const wasIdleHide = opts.idleHide;
  opts = { ...next, ...urlOverrides };
  audio.muted = !opts.sound;
  banner.className = `banner ${opts.banner}${bannerUp ? " show" : ""}`;
  if (opts.idleHide && !wasIdleHide && !view.isSpinning && !bannerUp) root.classList.add("idle");
  if (!opts.idleHide) { clearTimeout(idleTimer); root.classList.remove("idle"); }
}

// ---- state -----------------------------------------------------------------
let current: Wheel | null = null;
let pendingState: { wheel: Wheel; rotation: number } | null = null;
let bannerTimer: number | undefined;
let idleTimer: number | undefined;
let bannerUp = false;
applyOptions(opts);
if (opts.idleHide) root.classList.add("idle");

/** Returns true if the page is reloading. */
function reloadForNewBuild(build: string): boolean {
  // Guard against a reload loop if the served page is somehow still the old one.
  const key = "spinnr-overlay-reloaded-for";
  if (sessionStorage.getItem(key) === build) return false;
  sessionStorage.setItem(key, build);
  const url = new URL(location.href);
  url.searchParams.set("b", build); // also sidesteps any cached copy of the page
  location.replace(url.toString());
  return true;
}

function toWheel(w: OverlayWheel): Wheel {
  // The overlay always draws on a transparent background.
  return normalizeWheel({
    id: w.id, name: w.name, entries: w.entries,
    settings: { look: { ...w.look, background: "transparent" }, sound: w.sound } as Wheel["settings"],
  });
}

function setActive(active: boolean): void {
  if (!opts.idleHide) return;
  clearTimeout(idleTimer);
  if (active) root.classList.remove("idle");
  else idleTimer = window.setTimeout(() => root.classList.add("idle"), IDLE_FADE_DELAY_MS);
}

function showBanner(kickerText: string, text: string, autoHideMs?: number): void {
  clearTimeout(bannerTimer);
  kicker.textContent = kickerText;
  label.textContent = text;
  banner.classList.remove("show");
  void banner.offsetWidth; // restart the entrance animation
  banner.classList.add("show");
  bannerUp = true;
  setActive(true);
  if (autoHideMs) bannerTimer = window.setTimeout(hideBanner, autoHideMs);
}

function hideBanner(): void {
  clearTimeout(bannerTimer);
  if (!bannerUp) return;
  bannerUp = false;
  banner.classList.remove("show");
  view.clearHighlight();
  if (!view.isSpinning) setActive(false);
}

function applyState(wheel: Wheel, rotation: number): void {
  current = wheel;
  view.setWheel(wheel);
  view.setRotation(rotation);
}

async function handle(msg: OverlayMessage): Promise<void> {
  switch (msg.type) {
    case "asset":
      await addAsset(msg.id, msg.dataUrl);
      break;
    case "state": {
      // OBS keeps a browser source's page loaded across app updates. If the app is a newer build,
      // reload so this page runs the matching code (new themes, drawing, and so on).
      if (msg.build && msg.build !== __BUILD_ID__ && reloadForNewBuild(msg.build)) return;
      if (msg.options) applyOptions(msg.options);
      const wheel = toWheel(msg.wheel);
      if (view.isSpinning) pendingState = { wheel, rotation: msg.rotation };
      else applyState(wheel, msg.rotation);
      break;
    }
    case "spin": {
      hideBanner();
      setActive(true);
      current = toWheel(msg.wheel);
      view.setWheel(current);
      await view.replay(msg.plan, msg.targetId);
      if (pendingState) {
        // Keep the landed rotation; take the newer entries/look.
        const { wheel } = pendingState;
        pendingState = null;
        current = wheel;
        view.setWheel(wheel);
      }
      if (!bannerUp) setActive(false);
      break;
    }
    case "banner":
      if (msg.banner) showBanner("Winner!", msg.banner.label, opts.hideAfterSec * 1000 || undefined);
      else hideBanner();
      break;
    case "eliminated":
      showBanner(`Out · ${msg.remaining} left`, msg.label, 1800);
      break;
  }
}

// ---- connection ------------------------------------------------------------
// Messages are handled in order; a spin waits for earlier assets to decode.
let queue = Promise.resolve();
let retryMs = 500;

function connect(): void {
  const ws = new WebSocket(wsUrl);
  ws.onopen = () => { retryMs = 500; root.classList.remove("offline"); };
  ws.onmessage = (e) => {
    let msg: OverlayMessage;
    try { msg = JSON.parse(e.data); } catch { return; }
    // Spins must not wait behind a long-running previous spin, or banners would lag.
    if (msg.type === "spin") void handle(msg);
    else queue = queue.then(() => handle(msg)).catch((err) => console.error(err));
  };
  ws.onclose = () => {
    root.classList.add("offline");
    setTimeout(connect, retryMs);
    retryMs = Math.min(retryMs * 2, 5000);
  };
}

if (!current) root.classList.add("offline");
connect();
