import { h, toast } from "./dom";
import { inTauri, overlayInfo } from "../integrations/overlayBridge";
import { OVERLAY_DEFAULT_PORT } from "../overlay/protocol";

// Options are just URL parameters, so each OBS browser source can differ.
interface UrlOpts {
  sound: boolean;
  banner: "bottom" | "center" | "top";
  hide: number;
  idleHide: boolean;
}

const KEY = "spinnr:overlay-url-opts";
const opts: UrlOpts = { sound: false, banner: "bottom", hide: 0, idleHide: false, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };

function buildUrl(base: string): string {
  const p = new URLSearchParams();
  if (opts.sound) p.set("sound", "1");
  if (opts.banner !== "bottom") p.set("banner", opts.banner);
  if (opts.hide > 0) p.set("hide", String(opts.hide));
  if (opts.idleHide) p.set("idle", "hide");
  const q = p.toString();
  return q ? `${base}?${q}` : base;
}

export function overlaySection(): HTMLElement {
  const base = `http://127.0.0.1:${OVERLAY_DEFAULT_PORT}/overlay`;
  const urlInput = h("input", { type: "text", readOnly: true, class: "grow mono", value: buildUrl(base) });
  const status = h("small", { class: "muted" },
    inTauri ? "Checking…" : "The overlay server runs in the desktop app, not in a browser tab.");

  const refresh = () => {
    localStorage.setItem(KEY, JSON.stringify(opts));
    urlInput.value = buildUrl(base);
  };

  if (inTauri) {
    void overlayInfo().then((info) => {
      if (!info) return;
      status.textContent = info.error ?? "Running. Add a Browser source in OBS with this URL (1920×1080 or a square size).";
      status.classList.toggle("error", !!info.error);
    });
  }

  const check = (label: string, get: () => boolean, set: (v: boolean) => void, hint?: string) =>
    h("label", { class: "field" },
      h("span", { class: "row" },
        h("input", { type: "checkbox", class: "switch", checked: get(), onchange: (e: Event) => { set((e.target as HTMLInputElement).checked); refresh(); } }),
        label),
      hint && h("small", { class: "muted" }, hint));

  const bannerSel = h("select", {
    onchange: () => { opts.banner = bannerSel.value as UrlOpts["banner"]; refresh(); },
  }, (["bottom", "center", "top"] as const).map((v) => h("option", { value: v, selected: opts.banner === v }, v[0].toUpperCase() + v.slice(1))));

  const hideInput = h("input", {
    type: "number", min: "0", step: "1", value: String(opts.hide), style: { width: "80px" },
    oninput: () => { opts.hide = Math.max(0, Number(hideInput.value) || 0); refresh(); },
  });

  return h("section", { class: "settings-section" },
    h("h3", {}, "OBS overlay"),
    h("div", { class: "row" },
      urlInput,
      h("button", {
        onclick: async () => {
          await navigator.clipboard.writeText(urlInput.value);
          toast("Overlay URL copied");
        },
      }, "Copy"),
    ),
    status,
    check("Play sounds in the overlay", () => opts.sound, (v) => (opts.sound = v),
      "Tick “Control audio via OBS” on the source. Mute this window (🔊 at the top) to avoid hearing them twice."),
    check("Only show the wheel while it's in use", () => opts.idleHide, (v) => (opts.idleHide = v)),
    h("label", { class: "field" }, h("span", {}, "Banner position"), bannerSel),
    h("label", { class: "field" }, h("span", {}, "Hide banner after (seconds)"), hideInput,
      h("small", { class: "muted" }, "0 = stays until you close the winner popup in the app")),
  );
}
