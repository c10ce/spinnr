import type { OverlayOptions } from "../core/types";
import { store } from "../core/store";
import { h, toast } from "./dom";
import { inTauri, overlayInfo } from "../integrations/overlayBridge";
import { OVERLAY_DEFAULT_PORT } from "../overlay/protocol";

const set = (fn: (o: OverlayOptions) => void) => store.setOverlay(fn);

export function overlaySection(): HTMLElement {
  const o = store.state.overlay;
  const url = `http://127.0.0.1:${OVERLAY_DEFAULT_PORT}/overlay`;
  const status = h("small", { class: "muted" },
    inTauri ? "Checking…" : "The overlay server runs in the desktop app, not in a browser tab.");

  if (inTauri) {
    void overlayInfo().then((info) => {
      if (!info) return;
      status.textContent = info.error ?? "Running. Add a Browser source in OBS with this URL (1920×1080 or a square size).";
      status.classList.toggle("error", !!info.error);
    });
  }

  const check = (label: string, value: boolean, onChange: (v: boolean) => void, hint?: string) =>
    h("label", { class: "field" },
      h("span", { class: "row" },
        h("input", { type: "checkbox", class: "switch", checked: value, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }),
        label),
      hint && h("small", { class: "muted" }, hint));

  const bannerSel = h("select", {
    onchange: () => set((x) => (x.banner = bannerSel.value as OverlayOptions["banner"])),
  }, (["bottom", "center", "top"] as const).map((v) => h("option", { value: v, selected: o.banner === v }, v[0].toUpperCase() + v.slice(1))));

  const hideInput = h("input", {
    type: "number", min: "0", step: "1", value: String(o.hideAfterSec), style: { width: "80px" },
    oninput: () => set((x) => (x.hideAfterSec = Math.max(0, Number(hideInput.value) || 0))),
  });

  return h("section", { class: "settings-section" },
    h("h3", {}, "OBS overlay"),
    h("div", { class: "row" },
      h("input", { type: "text", readOnly: true, class: "grow mono", value: url }),
      h("button", {
        onclick: async () => {
          await navigator.clipboard.writeText(url);
          toast("Overlay URL copied");
        },
      }, "Copy"),
    ),
    status,
    h("small", { class: "muted" }, "These options apply to open overlays right away; there's no need to change the URL in OBS."),
    check("Play sounds in the overlay", o.sound, (v) => set((x) => (x.sound = v)),
      "Tick “Control audio via OBS” on the source. Mute this window (🔊 at the top) to avoid hearing them twice."),
    check("Only show the wheel while it's in use", o.idleHide, (v) => set((x) => (x.idleHide = v))),
    h("label", { class: "field" }, h("span", {}, "Banner position"), bannerSel),
    h("label", { class: "field" }, h("span", {}, "Hide banner after (seconds)"), hideInput,
      h("small", { class: "muted" }, "0 = stays until you close the winner popup in the app")),
  );
}
