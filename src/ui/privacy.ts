import type { AnalyticsChoice } from "../core/types";
import { store } from "../core/store";
import { ANALYTICS_AVAILABLE, WHAT_IS_SENT } from "../integrations/analytics";
import { h } from "./dom";

const choose = (c: AnalyticsChoice) => store.setPrivacy((p) => (p.analytics = c));

function sentList(): HTMLElement {
  return h("ul", { class: "privacy-list" },
    WHAT_IS_SENT.map((t) => h("li", {}, t)),
    h("li", { class: "never" }, "Never wheel names, entries (like chatters' names), settings, or anything that identifies you"));
}

/** Settings section: the opt-in toggle and the exact list of what's sent. */
export function privacySection(): HTMLElement | false {
  if (!ANALYTICS_AVAILABLE) return false; // built without stats: nothing to choose
  const on = store.state.privacy.analytics === "on";
  return h("section", { class: "settings-section" },
    h("h3", {}, "Privacy"),
    h("label", { class: "field" },
      h("span", { class: "row" },
        h("input", {
          type: "checkbox", class: "switch", checked: on,
          onchange: (e: Event) => choose((e.target as HTMLInputElement).checked ? "on" : "off"),
        }),
        "Share anonymous usage stats"),
      h("small", { class: "muted" }, "Helps c10ce see how Spinnr is used. Off unless you turn it on; stops at once when turned off.")),
    h("div", { class: "privacy-detail" }, h("small", { class: "muted" }, "What gets sent, via Fathom Analytics:"), sentList()),
  );
}

/** One-time card asking whether to share stats; shown until the user picks either option. */
export function mountPrivacyCard(): void {
  if (!ANALYTICS_AVAILABLE) return;
  let card: HTMLElement | null = null;
  const render = () => {
    const asking = store.state.privacy.analytics === "ask";
    if (!asking) { card?.remove(); card = null; return; }
    if (card) return;
    card = h("aside", { class: "privacy-card", role: "region", "aria-label": "Usage stats" },
      h("strong", {}, "Help improve Spinnr?"),
      h("p", {}, "Share anonymous counts, like how often wheels are spun. You can change this any time in Settings → Privacy."),
      h("details", {}, h("summary", {}, "What gets sent"), sentList()),
      h("div", { class: "row" },
        h("button", { onclick: () => choose("on") }, "Share anonymous stats"),
        h("button", { onclick: () => choose("off") }, "No thanks")),
    );
    document.body.append(card);
  };
  store.subscribe(render);
  render();
}
