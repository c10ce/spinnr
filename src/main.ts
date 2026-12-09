import { App } from "./ui/app";
import { bus } from "./core/bus";
import { store } from "./core/store";
import { startIntegrations } from "./integrations";

const app = new App(document.getElementById("app")!);
void startIntegrations(bus);

// Handy from the devtools console: spinnr.bus.exec("spin", {})
declare global {
  interface Window { spinnr: { app: App; bus: typeof bus; store: typeof store } }
}
window.spinnr = { app, bus, store };
