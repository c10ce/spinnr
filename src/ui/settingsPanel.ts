import type { WheelSettings } from "../core/types";
import { store } from "../core/store";
import { putAsset } from "../core/assets";
import { THEMES } from "../core/themes";
import { audio } from "../audio/audio";
import { h, pickFile, toast } from "./dom";
import { soundPicker } from "./soundPicker";
import { overlaySection } from "./overlaySection";
import { streamerbotSection } from "./streamerbotSection";
import { privacySection } from "./privacy";
import { desktopOnlySection } from "./webDemo";

const S = () => store.wheel.settings;
/** Settings edits redraw the wheel but don't rebuild the panel (keeps sliders smooth). */
const setS = (fn: (s: WheelSettings) => void, structural = false) =>
  store.mutate(() => fn(S()), { structural });

function section(title: string, ...fields: (HTMLElement | false)[]): HTMLElement {
  return h("section", { class: "settings-section" }, h("h3", {}, title), fields);
}

function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  // Only wrap single form controls in a <label>: a label containing buttons makes the browser
  // hover (and click) its first button whenever any part of the label is hovered.
  const single = control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement;
  return h(single ? "label" : "div", { class: "field" }, h("span", {}, label), control, hint && h("small", { class: "muted" }, hint));
}

function toggle(value: boolean, onChange: (v: boolean) => void, structural = false): HTMLElement {
  return h("input", {
    type: "checkbox", class: "switch", checked: value,
    onchange: (e: Event) => setS(() => onChange((e.target as HTMLInputElement).checked), structural),
  });
}

function select<T extends string>(value: T, options: [T, string][], onChange: (v: T) => void, structural = true) {
  const el = h("select", { onchange: () => setS(() => onChange(el.value as T), structural) },
    options.map(([v, l]) => h("option", { value: v, selected: v === value }, l)));
  return el;
}

function range(value: number, min: number, max: number, step: number, onChange: (v: number) => void, fmt = (v: number) => String(v)) {
  const out = h("output", {}, fmt(value));
  const input = h("input", {
    type: "range", min: String(min), max: String(max), step: String(step), value: String(value),
    oninput: () => { const v = Number(input.value); out.textContent = fmt(v); setS(() => onChange(v)); },
  });
  return h("div", { class: "range" }, input, out);
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function settingsPanel(): HTMLElement {
  const wheel = store.wheel;
  const s = S();

  const nameInput = h("input", {
    type: "text", value: wheel.name,
    onchange: () => store.mutate((st) => { st.wheels.find((w) => w.id === wheel.id)!.name = nameInput.value.trim() || "Untitled wheel"; }),
  });

  return h("div", { class: "panel-body" },
    section("Wheel",
      field("Name", nameInput),
      h("div", { class: "row" },
        h("button", {
          onclick: () => store.mutate((st) => {
            const copy = structuredClone(wheel);
            copy.id = crypto.randomUUID();
            copy.name = `${wheel.name} (copy)`;
            copy.history = [];
            st.wheels.push(copy);
            st.activeWheelId = copy.id;
          }),
        }, "Duplicate"),
        deleteWheelButton(wheel.id),
      ),
    ),

    section("Spin",
      field("Duration", range(s.spin.durationSec, 1, 20, 0.5, (v) => (S().spin.durationSec = v), (v) => `${v}s`)),
      field("Duration variation", range(s.spin.durationJitter, 0, 0.5, 0.05, (v) => (S().spin.durationJitter = v), pct)),
      field("Minimum turns", range(s.spin.minTurns, 1, 20, 1, (v) => (S().spin.minTurns = v))),
      field("Bounce at the end", toggle(s.spin.bounce, (v) => (S().spin.bounce = v)), "Overshoots slightly, then drifts back"),
    ),

    section("Winner",
      field("Mode", select(s.winner.mode, [["normal", "Normal"], ["elimination", "Elimination (last one standing wins)"]],
        (v) => (S().winner.mode = v))),
      s.winner.mode === "normal"
        ? field("After a win", select(s.winner.action,
            [["ask", "Ask: keep, remove or respin"], ["keep", "Keep the winner on the wheel"], ["remove", "Remove the winner"]],
            (v) => (S().winner.action = v)))
        : field("Delay between rounds", range(s.winner.eliminationDelaySec, 0.5, 10, 0.5,
            (v) => (S().winner.eliminationDelaySec = v), (v) => `${v}s`)),
      field("Confetti", toggle(s.winner.confetti, (v) => (S().winner.confetti = v))),
      field("Announce winner (text-to-speech)", toggle(s.sound.tts, (v) => (S().sound.tts = v), true)),
      s.sound.tts && field("Announcement",
        h("input", { type: "text", value: s.sound.ttsTemplate, onchange: (e: Event) => setS((x) => (x.sound.ttsTemplate = (e.target as HTMLInputElement).value)) }),
        "{name} becomes the winner"),
    ),

    section("Look",
      field("Theme", select(s.look.theme, Object.entries(THEMES).map(([k, t]) => [k, t.name]), (v) => (S().look.theme = v))),
      field("Slice size", select(s.look.sliceSizing, [["weighted", "Bigger for higher weight"], ["equal", "All equal (odds hidden)"]],
        (v) => (S().look.sliceSizing = v))),
      field("Background", select(s.look.background,
        [["theme", "Theme colour"], ["transparent", "Transparent"], ["chroma", "Chroma key"]], (v) => (S().look.background = v)),
        "Chroma key or transparent for OBS capture"),
      s.look.background === "chroma" && field("Chroma colour",
        h("input", { type: "color", value: s.look.chromaColor, oninput: (e: Event) => setS((x) => (x.look.chromaColor = (e.target as HTMLInputElement).value)) })),
      field("Pointer", select(s.look.pointer, [["triangle", "Triangle"], ["arrow", "Arrow"], ["pin", "Pin"]], (v) => (S().look.pointer = v))),
      field("Pointer colour",
        h("input", { type: "color", value: s.look.pointerColor, oninput: (e: Event) => setS((x) => (x.look.pointerColor = (e.target as HTMLInputElement).value)) })),
      field("Show labels", toggle(s.look.showLabels, (v) => (S().look.showLabels = v), true)),
      s.look.showLabels && field("Long labels", select(s.look.labelFit,
        [["wrap", "Wrap to two lines"], ["shrink", "Shrink to fit"], ["ellipsis", "Cut off with …"]],
        (v) => (S().look.labelFit = v))),
      field("Center image", h("div", { class: "row" },
        h("button", {
          onclick: async () => {
            const file = await pickFile("image/*");
            if (!file) return;
            const asset = await putAsset(file);
            setS((x) => (x.look.centerImageId = asset.id), true);
          },
        }, s.look.centerImageId ? "Replace" : "Upload"),
        s.look.centerImageId && h("button", { onclick: () => setS((x) => delete x.look.centerImageId, true) }, "Clear"),
      )),
    ),

    ...(__WEB_DEMO__ ? [desktopOnlySection()] : [overlaySection(), streamerbotSection()]),
    privacySection(),

    section("Sound",
      field("Master volume", range(s.sound.masterVolume, 0, 1, 0.05, (v) => { S().sound.masterVolume = v; audio.setMasterVolume(v); }, pct)),
      field("Click (each slice passing)", soundPicker(s.sound.click, "click", (r) => setS((x) => (x.sound.click = r ?? { kind: "none" }), true),
        { volume: () => S().sound.clickVolume })),
      field("Click volume", range(s.sound.clickVolume, 0, 1, 0.05, (v) => (S().sound.clickVolume = v), pct)),
      field("Click pitch follows speed", toggle(s.sound.clickPitchFollowsSpeed, (v) => (S().sound.clickPitchFollowsSpeed = v))),
      field("Spin start", soundPicker(s.sound.spinStart, "start", (r) => setS((x) => (x.sound.spinStart = r ?? { kind: "none" }), true),
        { volume: () => S().sound.spinStartVolume })),
      field("Spin start volume", range(s.sound.spinStartVolume, 0, 1, 0.05, (v) => (S().sound.spinStartVolume = v), pct)),
      field("Winner", soundPicker(s.sound.winner, "winner", (r) => setS((x) => (x.sound.winner = r ?? { kind: "none" }), true),
        { volume: () => S().sound.winnerVolume })),
      field("Winner volume", range(s.sound.winnerVolume, 0, 1, 0.05, (v) => (S().sound.winnerVolume = v), pct)),
    ),
  );
}

/** Two-step delete instead of a confirm() popup: the first click arms it for a few seconds. */
function deleteWheelButton(wheelId: string): HTMLElement {
  let armed: number | undefined;
  const btn = h("button", {
    class: "danger", disabled: store.state.wheels.length <= 1,
    title: "You can undo with Ctrl+Z",
    onclick: () => {
      if (armed === undefined) {
        btn.textContent = "Click again to delete";
        btn.classList.add("armed");
        armed = window.setTimeout(() => {
          armed = undefined;
          btn.textContent = "Delete wheel";
          btn.classList.remove("armed");
        }, 3000);
        return;
      }
      clearTimeout(armed);
      store.mutate((st) => {
        st.wheels = st.wheels.filter((w) => w.id !== wheelId);
        st.activeWheelId = st.wheels[0].id;
      });
      toast("Wheel deleted. Ctrl+Z to undo.", 3000);
    },
  }, "Delete wheel");
  return btn;
}
