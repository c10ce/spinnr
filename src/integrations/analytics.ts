import type { Bus } from "../core/bus";
import type { Integration } from "./index";
import { store } from "../core/store";
import { inTauri } from "../core/persist";
import { ANALYTICS_AVAILABLE, RELAY_URL, sizeBucket, type AnalyticsEvent } from "./analyticsEvents";
export { ANALYTICS_AVAILABLE, WHAT_IS_SENT } from "./analyticsEvents";

/**
 * Opt-in, anonymous usage counts sent to Fathom through a relay page on spinnr.c10ce.com.
 *
 * - Nothing loads or sends until the user turns it on, and turning it off removes the relay at once.
 * - Only the fixed event names below are sent: no wheel names, entry labels (often chatters'
 *   usernames), settings, paths or install IDs. Wheel sizes are grouped into ranges.
 * - Fathom's script runs only in the relay page, in a hidden cross-origin frame, so it can't reach
 *   this page or the app's Rust side.
 * - Only the installed desktop app sends. Development builds and browser tabs log instead.
 * - Offline means dropped: events are never stored to send later.
 */
const RELAY_ORIGIN = ANALYTICS_AVAILABLE ? new URL(RELAY_URL).origin : "";

type RelayMessage = { type: "open"; path: string } | { type: "event"; name: AnalyticsEvent };

const canSend = ANALYTICS_AVAILABLE && inTauri && import.meta.env.PROD;

class Analytics implements Integration {
  id = "analytics";
  name = "Anonymous usage stats";
  private frame: HTMLIFrameElement | null = null;
  private ready = false;
  private pending: RelayMessage[] = [];
  private openedSent = false;
  private knownWheels = new Set<string>();
  private offs: (() => void)[] = [];

  private get enabled(): boolean {
    return ANALYTICS_AVAILABLE && store.state.privacy.analytics === "on";
  }

  start(bus: Bus): void {
    this.knownWheels = new Set(store.state.wheels.map((w) => w.id));
    window.addEventListener("message", this.onMessage);
    this.offs.push(
      bus.on("spin:start", (e) => {
        const wheel = store.state.wheels.find((w) => w.id === e.wheelId);
        this.track("Spin");
        if (wheel) this.track(sizeBucket(wheel.entries.filter((x) => x.enabled).length));
      }),
    );
    store.subscribe(() => {
      for (const w of store.state.wheels) {
        if (!this.knownWheels.has(w.id)) { this.knownWheels.add(w.id); this.track("Wheel created"); }
      }
      this.sync();
    });
    this.sync();
  }

  stop(): void {
    this.offs.forEach((off) => off());
    window.removeEventListener("message", this.onMessage);
    this.teardown();
  }

  track(name: AnalyticsEvent): void {
    this.send({ type: "event", name });
  }

  /** Bring the relay in line with the setting. */
  private sync(): void {
    if (!this.enabled) { this.teardown(); return; }
    if (!this.openedSent) {
      this.openedSent = true;
      void appVersion().then((v) => this.send({ type: "open", path: `/app/${v}` }));
    }
    if (canSend && !this.frame) {
      const f = document.createElement("iframe");
      f.src = RELAY_URL;
      f.title = "Spinnr analytics relay";
      f.referrerPolicy = "no-referrer";
      f.setAttribute("sandbox", "allow-scripts allow-same-origin");
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
      document.body.append(f);
      this.frame = f;
      // If the relay never answers (offline, blocked), drop what's waiting rather than keep it.
      setTimeout(() => { if (!this.ready) this.pending = []; }, 15000);
    }
  }

  private teardown(): void {
    this.frame?.remove();
    this.frame = null;
    this.ready = false;
    this.pending = [];
  }

  private send(msg: RelayMessage): void {
    if (!this.enabled) return;
    if (!canSend) { console.debug("[analytics] would send", msg); return; }
    if (this.ready && this.frame?.contentWindow) this.frame.contentWindow.postMessage(msg, RELAY_ORIGIN);
    else if (this.pending.length < 20) this.pending.push(msg);
  }

  private onMessage = (e: MessageEvent): void => {
    if (e.origin !== RELAY_ORIGIN || e.source !== this.frame?.contentWindow) return;
    if ((e.data as { spinnrRelay?: string })?.spinnrRelay !== "ready") return;
    this.ready = true;
    this.pending.splice(0).forEach((m) => this.send(m));
  };
}

async function appVersion(): Promise<string> {
  if (!inTauri) return "0.0.0";
  try {
    const { getVersion } = await import("@tauri-apps/api/app");
    return await getVersion();
  } catch {
    return "0.0.0";
  }
}

export const analytics = new Analytics();
