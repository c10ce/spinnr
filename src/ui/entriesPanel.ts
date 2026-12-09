import type { Entry, Wheel } from "../core/types";
import { store } from "../core/store";
import { makeEntry, normalizeWheel, uniqueName } from "../core/defaults";
import { TooNewError, unwrapWheelExport, wrapWheelExport } from "../core/migrate";
import { parseCsv, parseLines, formatLines } from "../core/parse";
import { shuffle } from "../core/rng";
import { loadAssetBlob, putAsset } from "../core/assets";
import { themeOf } from "../core/themes";
import { download, h, pickFile, slug, toast } from "./dom";
import { soundPicker } from "./soundPicker";

let bulkMode = false;
const expanded = new Set<string>();

const editWheel = (fn: (entries: Entry[]) => void, structural = true) =>
  store.mutate(() => fn(store.wheel.entries), { structural });

export function entriesPanel(): HTMLElement {
  const wheel = store.wheel;
  const hidden = wheel.entries.filter((e) => !e.enabled).length;

  const addInput = h("input", {
    type: "text", placeholder: "Add an entry (Bob *3 for weight 3)…", class: "grow",
    onkeydown: (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      const parsed = parseLines(addInput.value);
      if (!parsed.length) return;
      editWheel((es) => es.push(...parsed.map((p) => makeEntry(p.label, p.weight))));
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".add-entry input")?.focus());
    },
  });

  const toolbar = h("div", { class: "toolbar" },
    h("button", { onclick: () => editWheel((es) => es.splice(0, es.length, ...shuffle(es))) }, "Shuffle"),
    h("button", {
      onclick: () => editWheel((es) => es.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))),
    }, "Sort A–Z"),
    h("button", { class: bulkMode ? "active" : "", onclick: () => { bulkMode = !bulkMode; store.setUi(() => {}); } },
      bulkMode ? "List view" : "Bulk edit"),
    h("button", { onclick: importEntries }, "Import"),
    h("button", { onclick: exportWheel }, "Export"),
    hidden > 0 && h("button", {
      class: "accent", title: "Put removed and eliminated entries back on the wheel",
      onclick: () => editWheel((es) => es.forEach((e) => (e.enabled = true))),
    }, `Restore ${hidden}`),
  );

  const body = bulkMode ? bulkEditor() : entryList();
  const count = wheel.entries.length - hidden;

  return h("div", { class: "panel-body" },
    h("div", { class: "add-entry" }, addInput),
    toolbar,
    h("div", { class: "muted small" }, `${count} on the wheel${hidden ? `, ${hidden} removed` : ""}`),
    body,
  );
}

function entryList(): HTMLElement {
  const wheel = store.wheel;
  const colors = themeOf(wheel.settings.look.theme).colors;
  let activeIdx = 0;
  const rows = wheel.entries.map((entry) => {
    const themeColor = colors[(entry.enabled ? activeIdx++ : 0) % colors.length];
    return entryRow(entry, themeColor);
  });
  if (!rows.length) return h("div", { class: "empty" }, "No entries yet. Type one above and press Enter.");
  return h("div", { class: "entry-list" }, rows);
}

function entryRow(entry: Entry, themeColor: string): HTMLElement {
  const open = expanded.has(entry.id);
  const set = (fn: (e: Entry) => void, structural = false) =>
    editWheel((es) => { const e = es.find((x) => x.id === entry.id); if (e) fn(e); }, structural);

  const row = h("div", { class: `entry-row${entry.enabled ? "" : " disabled"}` },
    h("input", {
      type: "checkbox", checked: entry.enabled, title: "On the wheel",
      onchange: (e: Event) => set((x) => (x.enabled = (e.target as HTMLInputElement).checked), true),
    }),
    h("input", {
      type: "color", class: "swatch", value: entry.color ?? themeColor,
      title: entry.color ? "Custom colour" : "Theme colour (click to override)",
      onchange: (e: Event) => set((x) => (x.color = (e.target as HTMLInputElement).value), true),
    }),
    entry.imageId && thumb(entry.imageId, entry.imageOnly),
    h("input", {
      type: "text", class: "grow label", value: entry.label,
      oninput: (e: Event) => set((x) => (x.label = (e.target as HTMLInputElement).value)),
    }),
    h("input", {
      type: "number", class: "weight", min: "0", step: "0.5", value: String(entry.weight), title: "Weight (chance)",
      oninput: (e: Event) => {
        const v = Number((e.target as HTMLInputElement).value);
        if (Number.isFinite(v) && v >= 0) set((x) => (x.weight = v));
      },
    }),
    h("button", {
      class: `icon-btn${open || entry.imageId || entry.winSound ? " active" : ""}`, title: "More options",
      onclick: () => { open ? expanded.delete(entry.id) : expanded.add(entry.id); store.setUi(() => {}); },
    }, "⋯"),
    h("button", {
      class: "icon-btn danger", title: "Delete",
      onclick: () => editWheel((es) => es.splice(es.findIndex((x) => x.id === entry.id), 1)),
    }, "×"),
  );

  if (!open) return row;

  const details = h("div", { class: "entry-details" },
    h("div", { class: "group" }, h("span", {}, "Image"),
      h("div", { class: "row" },
        h("button", {
          onclick: async () => {
            const file = await pickFile("image/*");
            if (!file) return;
            const asset = await putAsset(file);
            set((x) => (x.imageId = asset.id), true);
          },
        }, entry.imageId ? "Replace" : "Upload"),
        entry.imageId && h("button", { onclick: () => set((x) => { delete x.imageId; delete x.imageOnly; }, true) }, "Clear"),
      ),
    ),
    entry.imageId && h("label", { class: "inline" },
      h("input", {
        type: "checkbox", checked: !!entry.imageOnly,
        onchange: (e: Event) => set((x) => { if ((e.target as HTMLInputElement).checked) x.imageOnly = true; else delete x.imageOnly; }, true),
      }),
      h("span", { class: "stack" }, "Image only on the wheel", h("small", { class: "muted" }, "Name still used for the banner, history, etc.")),
    ),
    h("div", { class: "group" }, h("span", {}, "Win sound"),
      soundPicker(entry.winSound, "winner", (ref) => set((x) => { if (ref) x.winSound = ref; else delete x.winSound; }, true),
        { allowDefault: true }),
    ),
    entry.color && h("button", { onclick: () => set((x) => delete x.color, true) }, "Use theme colour"),
  );
  return h("div", {}, row, details);
}

function bulkEditor(): HTMLElement {
  const wheel = store.wheel;
  const ta = h("textarea", {
    class: "bulk", spellcheck: false,
    value: formatLines(wheel.entries.filter((e) => e.enabled)),
  });
  const apply = () => {
    const parsed = parseLines(ta.value);
    editWheel((es) => {
      // Keep existing entries (and their colours/images/sounds) where labels match.
      const pool = new Map<string, Entry[]>();
      for (const e of es) pool.set(e.label, [...(pool.get(e.label) ?? []), e]);
      const next = parsed.map((p) => {
        const reuse = pool.get(p.label)?.shift();
        return reuse ? { ...reuse, weight: p.weight, enabled: true } : makeEntry(p.label, p.weight);
      });
      const removed = es.filter((e) => !e.enabled && !next.includes(e));
      es.splice(0, es.length, ...next, ...removed);
    });
    toast(`${parsed.length} entries applied`);
  };
  return h("div", { class: "bulk-wrap" },
    h("div", { class: "muted small" }, "One entry per line. Add *3 after a name for three times the chance."),
    ta,
    h("div", { class: "row" }, h("button", { class: "primary", onclick: apply }, "Apply")),
  );
}

async function importEntries(): Promise<void> {
  const file = await pickFile(".txt,.csv,.json,text/plain,text/csv,application/json");
  if (!file) return;
  const text = await file.text();
  if (file.name.toLowerCase().endsWith(".json")) {
    try {
      const data = unwrapWheelExport(JSON.parse(text)) as Partial<Wheel>;
      const wheel = normalizeWheel({ ...data, id: undefined });
      wheel.name = uniqueName(wheel.name, store.state.wheels.map((w) => w.name));
      store.mutate((s) => { s.wheels.push(wheel); s.activeWheelId = wheel.id; });
      toast(`Imported wheel “${wheel.name}”`);
    } catch (e) {
      toast(e instanceof TooNewError ? e.message : "That JSON file isn't a Spinnr wheel", 5000);
    }
    return;
  }
  const parsed = file.name.toLowerCase().endsWith(".csv") ? parseCsv(text) : parseLines(text);
  editWheel((es) => es.push(...parsed.map((p) => makeEntry(p.label, p.weight))));
  toast(`Added ${parsed.length} entries`);
}

function exportWheel(): void {
  const w = store.wheel;
  void download(`${slug(w.name)}.spinnr.json`, JSON.stringify(wrapWheelExport(w), null, 2));
}

const thumbUrls = new Map<string, Promise<string | undefined>>();

/** Small preview of an entry's image; outlined when the slice shows the image instead of the name. */
function thumb(imageId: string, imageOnly?: boolean): HTMLElement {
  const img = h("img", { class: `entry-thumb${imageOnly ? " image-only" : ""}`, alt: "", title: imageOnly ? "Image only on the wheel" : "Has an image" });
  if (!thumbUrls.has(imageId)) {
    thumbUrls.set(imageId, loadAssetBlob(imageId).then((b) => (b ? URL.createObjectURL(b) : undefined)));
  }
  thumbUrls.get(imageId)!.then((url) => { if (url) img.src = url; else img.remove(); });
  return img;
}
