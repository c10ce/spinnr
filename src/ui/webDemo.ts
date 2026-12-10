// Pieces only the browser demo (npm run build:web) shows. The demo is the same app, minus what
// needs the desktop app: the OBS overlay server, Streamer.bot, durable file saves and stats.
import { h } from "./dom";

/** Where visitors get the desktop app: the docs front page, one folder up from /app/. */
const SITE = "../";

/** Slim bar above the app saying what the demo is, and where the full app is. */
export function mountDemoBanner(): void {
  document.documentElement.classList.add("web-demo");
  const bar = h("div", { class: "demo-banner", role: "note" },
    h("span", {},
      h("strong", {}, "Spinnr browser demo. "),
      "Your wheels are saved in this browser only, so use Export to keep a copy. ",
      "The OBS overlay and Streamer.bot need the desktop app."),
    h("a", { class: "btn", href: SITE }, "Get the desktop app"));
  document.body.prepend(bar);

  // Ask the browser not to clear this site's storage when space runs low. Some browsers grant it
  // quietly, some never; either way nothing is shown to the user.
  void navigator.storage?.persist?.().catch(() => {});
}

/** Stands in for the OBS overlay and Streamer.bot settings in the demo. */
export function desktopOnlySection(): HTMLElement {
  return h("section", { class: "settings-section" },
    h("h3", {}, "OBS overlay and Streamer.bot"),
    h("small", { class: "muted" },
      "These need the desktop app: it runs the overlay page OBS shows, and connects to Streamer.bot so chat can join with a command. ",
      "Wheels you export here can be imported into the desktop app."),
    h("a", { class: "btn", href: SITE }, "Get the desktop app"),
  );
}
