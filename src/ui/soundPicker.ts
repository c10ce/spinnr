import type { SoundRef } from "../core/types";
import { putAsset } from "../core/assets";
import { audio, BUILTIN_SOUNDS } from "../audio/audio";
import { h, pickFile } from "./dom";

/**
 * A <select> of built-in sounds plus "Upload…", with a preview button.
 * `use` puts the most fitting built-ins first.
 */
export function soundPicker(
  value: SoundRef | undefined,
  use: "click" | "winner" | "start",
  onChange: (ref: SoundRef | undefined) => void,
  opts: { allowDefault?: boolean; volume?: () => number } = {},
): HTMLElement {
  const select = h("select");
  const add = (v: string, label: string, parent: HTMLElement = select) =>
    parent.append(h("option", { value: v }, label));

  if (opts.allowDefault) add("default", "Wheel default");
  add("none", "None");
  const best = h("optgroup", { label: "Built-in" });
  const other = h("optgroup", { label: "Other built-in" });
  for (const s of BUILTIN_SOUNDS) add(`builtin:${s.name}`, s.label, s.use === use ? best : other);
  select.append(best, other);
  if (value?.kind === "asset") add(`asset:${value.assetId}`, `Custom: ${value.name}`);
  add("upload", "Upload file…");

  const current = () =>
    !value ? "default"
    : value.kind === "none" ? "none"
    : value.kind === "builtin" ? `builtin:${value.name}`
    : `asset:${value.assetId}`;
  select.value = current();

  select.addEventListener("change", async () => {
    const v = select.value;
    if (v === "upload") {
      const file = await pickFile("audio/*");
      if (!file) { select.value = current(); return; }
      const asset = await putAsset(file);
      value = { kind: "asset", assetId: asset.id, name: asset.name };
      onChange(value);
      return;
    }
    if (v === "default") value = undefined;
    else if (v === "none") value = { kind: "none" };
    else if (v.startsWith("builtin:")) value = { kind: "builtin", name: v.slice(8) as never };
    onChange(value);
  });

  const preview = h("button", {
    class: "icon-btn", title: "Preview",
    onclick: () => void audio.play(value ?? { kind: "builtin", name: "tada" }, { volume: opts.volume?.() ?? 0.8 }),
  }, "▶");

  return h("div", { class: "sound-picker" }, select, preview);
}
