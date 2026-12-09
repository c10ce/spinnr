import type { Entry, Wheel } from "../core/types";
import { pickWeighted, randomFloat } from "../core/rng";
import { audio } from "../audio/audio";
import { computeSlices, mod, planSpin, rotationAt, sliceIndexAt, TAU, type Slice, type SpinPlan } from "./geometry";
export type { SpinPlan };
import { drawWheel } from "./renderer";

/** Clicks closer together than this are merged (a fast wheel would otherwise buzz). */
const MIN_CLICK_GAP_MS = 28;

export interface SpinResult {
  entry: Entry;
}

/** Owns the canvas, the current rotation, and the spin animation. */
export class WheelView {
  readonly canvas = document.createElement("canvas");
  private ctx = this.canvas.getContext("2d")!;
  private wheel: Wheel;
  private rotation = 0;
  private slices: Slice[] = [];
  private highlight: number | undefined;
  private spinning = false;
  private cssW = 0;
  private cssH = 0;
  private drawQueued = false;

  constructor(wheel: Wheel) {
    this.wheel = wheel;
    this.canvas.className = "wheel-canvas";
    new ResizeObserver(() => this.resize()).observe(this.canvas);
  }

  get isSpinning(): boolean {
    return this.spinning;
  }

  setWheel(wheel: Wheel): void {
    if (this.spinning) return; // never swap the wheel mid-spin
    this.wheel = wheel;
    this.slices = computeSlices(wheel.entries, wheel.settings.look.sliceSizing);
    this.requestDraw();
  }

  clearHighlight(): void {
    if (this.highlight === undefined) return;
    this.highlight = undefined;
    this.requestDraw();
  }

  requestDraw = (): void => {
    if (this.drawQueued) return;
    this.drawQueued = true;
    requestAnimationFrame(() => {
      this.drawQueued = false;
      this.draw();
    });
  };

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.cssW = rect.width;
    this.cssH = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  private draw(): void {
    drawWheel(this.ctx, this.cssW, this.cssH, {
      rotation: this.rotation,
      slices: this.slices,
      look: this.wheel.settings.look,
      highlight: this.highlight,
      requestRedraw: this.requestDraw,
    });
  }

  /** Is the point (client coords) on the wheel's hub? */
  hitsHub(clientX: number, clientY: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    const pointerRoom = Math.min(this.cssW, this.cssH) * 0.06;
    const r = Math.min(this.cssW, this.cssH) / 2 - pointerRoom;
    const cx = rect.left + this.cssW / 2;
    const cy = rect.top + this.cssH / 2 + pointerRoom / 3;
    return Math.hypot(clientX - cx, clientY - cy) <= r;
  }

  get currentRotation(): number {
    return this.rotation;
  }

  setRotation(r: number): void {
    if (this.spinning) return;
    this.rotation = r;
    this.requestDraw();
  }

  /**
   * Spin to a winner picked up front with crypto randomness.
   * `onPlanned` receives the plan before the animation starts, so mirrors
   * (the OBS overlay) can replay the exact same spin.
   * Resolves when the wheel has stopped, or null if there's nothing to spin.
   */
  spin(onPlanned?: (plan: SpinPlan, targetId: string) => void): Promise<SpinResult | null> {
    if (this.spinning) return Promise.resolve(null);
    this.slices = computeSlices(this.wheel.entries, this.wheel.settings.look.sliceSizing);
    const target = pickWeighted(this.slices, (s) => s.entry.weight);
    if (!target) return Promise.resolve(null);
    const plan = planSpin(this.rotation, target, this.wheel.settings.spin, randomFloat);
    onPlanned?.(plan, target.entry.id);
    return this.animate(plan, target);
  }

  /** Play back a spin planned elsewhere (used by the overlay). */
  replay(plan: SpinPlan, targetId: string): Promise<SpinResult | null> {
    if (this.spinning) return Promise.resolve(null);
    this.slices = computeSlices(this.wheel.entries, this.wheel.settings.look.sliceSizing);
    const target = this.slices.find((s) => s.entry.id === targetId);
    if (!target) return Promise.resolve(null);
    this.rotation = plan.from;
    return this.animate(plan, target);
  }

  private animate(plan: SpinPlan, target: Slice): Promise<SpinResult> {
    const { sound } = this.wheel.settings;
    this.spinning = true;
    this.highlight = undefined;

    audio.setMasterVolume(sound.masterVolume);
    audio.preload(sound.click);
    void audio.play(sound.spinStart, { volume: sound.spinStartVolume });

    const slices = this.slices;
    let lastIndex = sliceIndexAt(this.rotation, slices);
    let lastClick = 0;
    let prevRot = this.rotation;
    let prevTime = performance.now();
    const start = prevTime;

    return new Promise((resolve) => {
      const frame = (now: number) => {
        const t = (now - start) / plan.durationMs;
        this.rotation = rotationAt(plan, t);
        const dt = Math.max(1, now - prevTime);
        const speed = Math.abs(this.rotation - prevRot) / dt * 1000; // rad/s
        prevRot = this.rotation;
        prevTime = now;

        const idx = sliceIndexAt(this.rotation, slices);
        if (idx !== lastIndex) {
          lastIndex = idx;
          if (now - lastClick >= MIN_CLICK_GAP_MS) {
            lastClick = now;
            // A peg passes: pitch rises with speed so the wind-down is audible.
            const rate = sound.clickPitchFollowsSpeed ? Math.min(1.5, Math.max(0.75, 0.8 + speed / 25)) : 1;
            void audio.play(sound.click, { volume: sound.clickVolume, rate });
          }
        }

        this.draw();
        if (t < 1) {
          requestAnimationFrame(frame);
          return;
        }
        this.rotation = mod(plan.to, TAU);
        this.spinning = false;
        this.highlight = slices.indexOf(target);
        this.draw();
        resolve({ entry: target.entry });
      };
      requestAnimationFrame(frame);
    });
  }
}
