import type { Entry, PanelTab } from "../core/types";
import { store } from "../core/store";
import { bus } from "../core/bus";
import { makeEntry, makeWheel, uniqueName } from "../core/defaults";
import { themeOf } from "../core/themes";
import { activeEntries } from "../wheel/geometry";
import { WheelView } from "../wheel/WheelView";
import { audio, speak } from "../audio/audio";
import { confetti } from "./confetti";
import { h, isTyping, toast } from "./dom";
import { entriesPanel } from "./entriesPanel";
import { settingsPanel } from "./settingsPanel";
import { historyPanel } from "./historyPanel";

export class App {
  private view = new WheelView(store.wheel);
  private root: HTMLElement;
  private stage = h("div", { class: "stage" });
  private side = h("aside", { class: "side" });
  private topbar = h("div", { class: "topbar" });
  private modal: HTMLElement | null = null;
  /** Bumped to cancel an elimination run in progress. */
  private runToken = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    this.stage.append(this.topbar, h("div", { class: "wheel-wrap" }, this.view.canvas));
    root.append(h("div", { class: "layout" }, this.stage, this.side));

    this.view.canvas.addEventListener("click", (e) => {
      if (this.view.hitsHub(e.clientX, e.clientY)) void this.spin();
    });
    document.addEventListener("keydown", (e) => this.onKey(e));
    store.subscribe((structural) => this.onChange(structural));
    this.registerCommands();
    this.onChange(true);
  }

  // ---- state → DOM -------------------------------------------------------

  private onChange(structural: boolean): void {
    this.view.setWheel(store.wheel);
    this.applyBackground();
    this.root.classList.toggle("panel-closed", !store.state.ui.panelOpen);
    audio.muted = store.state.ui.muted;
    if (structural) {
      this.renderTopbar();
      this.renderSide();
    }
  }

  private applyBackground(): void {
    const look = store.wheel.settings.look;
    const bg = look.background === "transparent" ? "transparent"
      : look.background === "chroma" ? look.chromaColor
      : themeOf(look.theme).background;
    this.stage.style.background = bg;
    document.documentElement.classList.toggle("transparent", look.background === "transparent");
  }

  private renderTopbar(): void {
    const { wheels, activeWheelId, ui } = store.state;
    const picker = h("select", {
      class: "wheel-select", title: "Switch wheel",
      onchange: () => this.selectWheel(picker.value),
    }, wheels.map((w) => h("option", { value: w.id, selected: w.id === activeWheelId }, w.name)));

    this.topbar.replaceChildren(
      picker,
      h("button", { title: "New wheel", onclick: () => this.newWheel() }, "+ New"),
      h("div", { class: "grow" }),
      h("button", { class: "primary spin-btn", onclick: () => void this.spin(), title: "Spin (Space)" }, "Spin"),
      h("button", { class: "icon-btn", title: "Undo (Ctrl+Z)", disabled: !store.canUndo, onclick: () => store.undo() }, "↶"),
      h("button", {
        class: `icon-btn${ui.muted ? " active" : ""}`,
        title: ui.muted ? "Sounds muted in this window (the OBS overlay can still play them)" : "Mute this window",
        onclick: () => store.setUi((u) => (u.muted = !u.muted)),
      }, ui.muted ? "🔇" : "🔊"),
      h("button", { class: "icon-btn", title: "Fullscreen (F)", onclick: () => toggleFullscreen() }, "⛶"),
      h("button", {
        class: "icon-btn", title: ui.panelOpen ? "Hide panel (H)" : "Show panel (H)",
        onclick: () => store.setUi((u) => (u.panelOpen = !u.panelOpen)),
      }, ui.panelOpen ? "⟩" : "⟨"),
    );
  }

  private renderSide(): void {
    // Keep scroll position across rebuilds.
    const scroll = this.side.querySelector(".panel-body")?.scrollTop ?? 0;
    const tab = store.state.ui.tab;
    const tabs: [PanelTab, string][] = [["entries", "Entries"], ["settings", "Settings"], ["history", "History"]];
    const body = tab === "entries" ? entriesPanel() : tab === "settings" ? settingsPanel() : historyPanel();
    this.side.replaceChildren(
      h("nav", { class: "tabs" }, tabs.map(([t, label]) =>
        h("button", { class: t === tab ? "active" : "", onclick: () => store.setUi((u) => (u.tab = t)) }, label))),
      body,
    );
    body.scrollTop = scroll;
  }

  // ---- actions -----------------------------------------------------------

  private selectWheel(id: string): void {
    if (this.view.isSpinning) return;
    this.runToken++;
    this.closeModal();
    store.setUi(() => (store.state.activeWheelId = id));
    const w = store.wheel;
    bus.emit("wheel:selected", { wheelId: w.id, wheelName: w.name });
  }

  private newWheel(): void {
    // No name prompt: rename it any time under Settings → Wheel.
    const w = makeWheel(uniqueName("New wheel", store.state.wheels.map((x) => x.name)));
    store.mutate((s) => { s.wheels.push(w); s.activeWheelId = w.id; s.ui.tab = "entries"; });
  }

  async spin(): Promise<boolean> {
    if (this.view.isSpinning) return false;
    this.closeModal();
    const wheel = store.wheel;
    if (activeEntries(wheel.entries).length === 0) {
      toast("Add some entries first");
      return false;
    }
    const token = ++this.runToken;
    bus.emit("spin:start", { wheelId: wheel.id, wheelName: wheel.name });
    const result = await this.view.spin((plan, targetId) =>
      bus.emit("spin:planned", { wheelId: wheel.id, plan, targetId }));
    if (!result || token !== this.runToken) return !!result;

    const { winner } = wheel.settings;
    const remaining = activeEntries(wheel.entries).length;
    if (winner.mode === "elimination" && remaining > 1) {
      this.eliminate(result.entry, token);
    } else {
      this.celebrate(result.entry);
    }
    return true;
  }

  private eliminate(entry: Entry, token: number): void {
    const wheel = store.wheel;
    store.mutate(() => {
      const e = wheel.entries.find((x) => x.id === entry.id);
      if (e) e.enabled = false;
      wheel.history.push({ at: Date.now(), entryId: entry.id, label: entry.label, kind: "eliminated" });
    });
    bus.emit("spin:end", { wheelId: wheel.id, wheelName: wheel.name, winner: { entryId: entry.id, label: entry.label }, kind: "eliminated" });
    void audio.play({ kind: "builtin", name: "pop" }, { volume: wheel.settings.sound.clickVolume });

    const left = activeEntries(wheel.entries);
    toast(`${entry.label} is out! ${left.length} left`);
    if (left.length === 1) {
      setTimeout(() => token === this.runToken && this.celebrate(left[0]), 700);
    } else {
      setTimeout(() => { if (token === this.runToken) void this.spin(); }, wheel.settings.winner.eliminationDelaySec * 1000);
    }
  }

  private celebrate(entry: Entry): void {
    const wheel = store.wheel;
    const s = wheel.settings;
    store.mutate(() => wheel.history.push({ at: Date.now(), entryId: entry.id, label: entry.label, kind: "win" }), { undo: false });
    bus.emit("spin:end", { wheelId: wheel.id, wheelName: wheel.name, winner: { entryId: entry.id, label: entry.label }, kind: "win" });

    void audio.play(entry.winSound ?? s.sound.winner, { volume: s.sound.winnerVolume });
    if (s.sound.tts) speak(s.sound.ttsTemplate.replaceAll("{name}", entry.label));
    if (s.winner.confetti) confetti();

    const removeWinner = () => {
      this.view.clearHighlight();
      store.mutate(() => { const e = wheel.entries.find((x) => x.id === entry.id); if (e) e.enabled = false; });
    };

    const elimination = s.winner.mode === "elimination";
    const buttons: HTMLElement[] = [];
    if (elimination) {
      buttons.push(h("button", {
        class: "primary",
        onclick: () => { this.closeModal(); store.mutate(() => wheel.entries.forEach((e) => (e.enabled = true))); },
      }, "Restore all & close"));
      buttons.push(h("button", { onclick: () => this.closeModal() }, "Close"));
    } else if (s.winner.action === "ask") {
      buttons.push(
        h("button", { class: "primary", onclick: () => this.closeModal() }, "Keep"),
        h("button", { onclick: () => { this.closeModal(); removeWinner(); } }, "Remove"),
        h("button", { onclick: () => { this.closeModal(); void this.spin(); } }, "Respin"),
      );
    } else {
      buttons.push(h("button", { class: "primary", onclick: () => this.closeModal() }, "Close"));
      if (s.winner.action === "remove") removeWinner();
    }

    this.closeModal();
    this.modal = h("div", { class: "modal-backdrop", onclick: (e: Event) => e.target === this.modal && this.closeModal() },
      h("div", { class: "modal winner" },
        h("div", { class: "muted" }, elimination ? "Last one standing" : "We have a winner!"),
        h("div", { class: "winner-name" }, entry.label),
        h("div", { class: "row center" }, buttons),
      ));
    this.stage.append(this.modal);
    (buttons[0] as HTMLButtonElement).focus();
  }

  private closeModal(): void {
    if (!this.modal) return;
    this.modal.remove();
    this.modal = null;
    this.view.clearHighlight();
    bus.emit("winner:dismissed", { wheelId: store.wheel.id });
  }

  get rotation(): number {
    return this.view.currentRotation;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === "Escape" && this.modal) { this.closeModal(); return; }
    if (isTyping(e)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); store.undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === " " || (e.key === "Enter" && !this.modal)) { e.preventDefault(); void this.spin(); }
    else if (e.key.toLowerCase() === "h") store.setUi((u) => (u.panelOpen = !u.panelOpen));
    else if (e.key.toLowerCase() === "f") toggleFullscreen();
  }

  // ---- integration commands -----------------------------------------------

  private registerCommands(): void {
    const target = (ref?: string) => {
      const w = store.findWheel(ref);
      if (!w) throw new Error(`No wheel named “${ref}”`);
      return w;
    };

    bus.handle("spin", async ({ wheel }) => {
      const w = target(wheel);
      if (w.id !== store.state.activeWheelId) this.selectWheel(w.id);
      if (this.view.isSpinning) return { ok: false, error: "Already spinning" };
      return { ok: await this.spin() };
    });

    bus.handle("selectWheel", ({ wheel }) => {
      const w = target(wheel);
      this.selectWheel(w.id);
      return { ok: true };
    });

    bus.handle("addEntry", ({ label, weight, wheel, unique }) => {
      const w = target(wheel);
      const clean = label.trim();
      if (!clean) return { ok: false, error: "Empty label" };
      const existing = w.entries.find((e) => e.label.toLowerCase() === clean.toLowerCase());
      if (unique && existing) {
        if (existing.enabled) return { ok: false, error: "already on the wheel" };
        // Removed earlier (won or eliminated): put them back rather than duplicating.
        store.mutate(() => (existing.enabled = true));
      } else {
        store.mutate(() => w.entries.push(makeEntry(clean, weight ?? 1)));
      }
      bus.emit("entries:changed", { wheelId: w.id, count: activeEntries(w.entries).length });
      return { ok: true };
    });

    bus.handle("removeEntry", ({ label, wheel }) => {
      const w = target(wheel);
      const i = w.entries.findIndex((e) => e.label.toLowerCase() === label.toLowerCase());
      if (i < 0) return { ok: false, error: `No entry “${label}”` };
      store.mutate(() => w.entries.splice(i, 1));
      bus.emit("entries:changed", { wheelId: w.id, count: activeEntries(w.entries).length });
      return { ok: true };
    });

    bus.handle("restoreEntries", ({ wheel }) => {
      const w = target(wheel);
      store.mutate(() => w.entries.forEach((e) => (e.enabled = true)));
      return { ok: true };
    });
  }
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
}
