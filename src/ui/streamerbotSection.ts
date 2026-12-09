import type { StreamerbotConfig } from "../core/types";
import { store } from "../core/store";
import { streamerbot } from "../integrations/streamerbot";
import { h, toast } from "./dom";

const set = (fn: (c: StreamerbotConfig) => void) => store.setIntegrations((i) => fn(i.streamerbot));

function text(label: string, value: string, onChange: (v: string) => void, opts: { type?: string; placeholder?: string; hint?: string } = {}) {
  return h("label", { class: "field" },
    h("span", {}, label),
    h("input", {
      type: opts.type ?? "text", value, placeholder: opts.placeholder ?? "", autocomplete: "off",
      onchange: (e: Event) => onChange((e.target as HTMLInputElement).value),
    }),
    opts.hint && h("small", { class: "muted" }, opts.hint));
}

let unsubscribe: (() => void) | null = null;

export function streamerbotSection(): HTMLElement {
  const c = store.state.integrations.streamerbot;

  const statusEl = h("div", { class: "sb-status" });
  const activityEl = h("ul", { class: "sb-activity" });

  // The panel is rebuilt often; keep exactly one live subscription.
  unsubscribe?.();
  unsubscribe = streamerbot.subscribe((status, activity) => {
    const [cls, label] =
      status.state === "connected" ? ["ok", `Connected${status.version ? ` to Streamer.bot ${status.version}` : ""}`]
      : status.state === "connecting" ? ["pending", "Connecting…"]
      : status.state === "error" ? ["bad", status.message]
      : ["off", "Off"];
    statusEl.className = `sb-status ${cls}`;
    statusEl.textContent = label;
    // The log only means something while connected (it also lists errors from Streamer.bot).
    activityEl.hidden = status.state !== "connected" || activity.length === 0;
    activityEl.replaceChildren(...activity.map((a) =>
      h("li", { class: a.ok ? "" : "bad" },
        h("span", { class: "muted small" }, new Date(a.at).toLocaleTimeString()), " ", a.text)));
  });

  return h("section", { class: "settings-section" },
    h("h3", {}, "Streamer.bot"),
    h("label", { class: "field" },
      h("span", { class: "row" },
        h("input", {
          type: "checkbox", class: "switch", checked: c.enabled,
          onchange: (e: Event) => set((x) => (x.enabled = (e.target as HTMLInputElement).checked)),
        }),
        "Connect to Streamer.bot"),
      h("small", { class: "muted" }, "Uses Streamer.bot's WebSocket server (Servers/Clients → WebSocket Server)."),
    ),
    statusEl,
    h("div", { class: "row" },
      h("div", { class: "grow" }, text("Host", c.host, (v) => set((x) => (x.host = v.trim() || "127.0.0.1")))),
      h("div", { style: { width: "90px" } }, text("Port", String(c.port), (v) => {
        const n = Number(v);
        if (Number.isInteger(n) && n > 0 && n < 65536) set((x) => (x.port = n));
      }, { type: "number" })),
    ),
    text("Password", c.password, (v) => set((x) => (x.password = v)), {
      type: "password", placeholder: "Leave empty if authentication is off",
      hint: "Saved on this computer only.",
    }),
    text("Winner action", c.winnerAction, (v) => set((x) => (x.winnerAction = v)), {
      placeholder: "Spinnr Winner",
      hint: "Streamer.bot action run on each win. Arguments: %spinnrWinner%, %spinnrWheel%, %spinnrKind%, %spinnrRemaining%.",
    }),
    text("Eliminated action (optional)", c.eliminatedAction, (v) => set((x) => (x.eliminatedAction = v)), {
      placeholder: "none", hint: "Run for each entry knocked out in elimination mode.",
    }),
    text("Spin start action (optional)", c.spinStartAction, (v) => set((x) => (x.spinStartAction = v)), { placeholder: "none" }),
    h("div", { class: "row" },
      h("button", {
        onclick: async () => {
          try { await streamerbot.testWinner(); toast("Sent a test winner to Streamer.bot"); }
          catch (e) { toast((e as Error).message); }
        },
      }, "Send test winner"),
      h("button", { onclick: () => streamerbot.reconnect() }, "Reconnect"),
    ),
    activityEl,
  );
}
