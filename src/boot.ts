import { App } from "./ui/app";
import { bus } from "./core/bus";
import { loadProblem, store } from "./core/store";
import { toast } from "./ui/dom";
import { mountPrivacyCard } from "./ui/privacy";
import { mountDemoBanner } from "./ui/webDemo";
import { registerIntegration, startIntegrations } from "./integrations";
import { overlayBridge } from "./integrations/overlayBridge";
import { streamerbot } from "./integrations/streamerbot";
import { analytics } from "./integrations/analytics";

if (__WEB_DEMO__) mountDemoBanner();
const app = new App(document.getElementById("app")!);
if (!__WEB_DEMO__) {
  // The browser demo has no overlay server, Streamer.bot connection or stats.
  registerIntegration(overlayBridge(() => app.rotation));
  registerIntegration(streamerbot);
  registerIntegration(analytics);
}
void startIntegrations(bus);
mountPrivacyCard();

if (loadProblem) {
  // Saving stays off so the starter wheel can't overwrite what's on disk.
  toast(`Your saved wheels couldn't be opened, so changes won't be saved: ${loadProblem}`, 15000);
}

// Handy from the devtools console: spinnr.bus.exec("spin", {})
declare global {
  interface Window { spinnr: { app: App; bus: typeof bus; store: typeof store } }
}
window.spinnr = { app, bus, store };
