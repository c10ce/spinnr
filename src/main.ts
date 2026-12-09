import { App } from "./ui/app";
import { bus } from "./core/bus";
import { store } from "./core/store";
import { registerIntegration, startIntegrations } from "./integrations";
import { overlayBridge } from "./integrations/overlayBridge";
import { streamerbot } from "./integrations/streamerbot";

const app = new App(document.getElementById("app")!);
registerIntegration(overlayBridge(() => app.rotation));
registerIntegration(streamerbot);
void startIntegrations(bus);

// Handy from the devtools console: spinnr.bus.exec("spin", {})
declare global {
  interface Window { spinnr: { app: App; bus: typeof bus; store: typeof store } }
}
window.spinnr = { app, bus, store };
