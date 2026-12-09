import { store } from "../core/store";
import { csvEscape } from "../core/parse";
import { download, h, slug } from "./dom";

export function historyPanel(): HTMLElement {
  const wheel = store.wheel;
  const wins = wheel.history.filter((x) => x.kind === "win");

  const counts = new Map<string, number>();
  for (const w of wins) counts.set(w.label, (counts.get(w.label) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  const exportCsv = () => {
    const rows = ["time,label,result", ...wheel.history.map((x) =>
      [new Date(x.at).toISOString(), csvEscape(x.label), x.kind].join(","))];
    void download(`${slug(wheel.name)}-history.csv`, rows.join("\n"), "text/csv");
  };

  return h("div", { class: "panel-body" },
    h("div", { class: "toolbar" },
      h("button", { onclick: exportCsv, disabled: !wheel.history.length }, "Export CSV"),
      h("button", {
        class: "danger", disabled: !wheel.history.length,
        onclick: () => store.mutate(() => (store.wheel.history = [])),
      }, "Clear"),
    ),
    top.length > 0 && h("section", { class: "settings-section" },
      h("h3", {}, `Most wins (${wins.length} spins)`),
      h("ol", { class: "stats" }, top.map(([label, n]) => h("li", {}, h("span", {}, label), h("b", {}, n)))),
    ),
    wheel.history.length === 0
      ? h("div", { class: "empty" }, "No spins yet.")
      : h("ul", { class: "history" }, [...wheel.history].reverse().map((x) =>
          h("li", { class: x.kind },
            h("span", { class: "label" }, x.label),
            h("span", { class: "muted small" }, `${x.kind === "eliminated" ? "out · " : ""}${new Date(x.at).toLocaleString()}`)))),
  );
}
