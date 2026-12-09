import type { BuiltinSound, SoundRef } from "../core/types";
import { loadAssetBlob } from "../core/assets";

// Web Audio engine. Built-in sounds are synthesised (no files to ship);
// custom sounds are decoded once from IndexedDB and cached as AudioBuffers.

export const BUILTIN_SOUNDS: { name: BuiltinSound; label: string; use: "click" | "winner" | "start" }[] = [
  { name: "tick", label: "Tick", use: "click" },
  { name: "wood", label: "Wood block", use: "click" },
  { name: "pop", label: "Pop", use: "click" },
  { name: "blip", label: "Blip", use: "click" },
  { name: "whoosh", label: "Whoosh", use: "start" },
  { name: "tada", label: "Ta-da", use: "winner" },
  { name: "fanfare", label: "Fanfare", use: "winner" },
  { name: "chime", label: "Chime", use: "winner" },
];

export interface PlayOptions {
  volume?: number;
  /** Playback rate / pitch multiplier. */
  rate?: number;
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private noise: AudioBuffer | null = null;

  /** Must be called from a user gesture at least once (browser autoplay rules). */
  private ensure(): { ctx: AudioContext; out: GainNode } {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: "interactive" });
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return { ctx: this.ctx, out: this.master! };
  }

  setMasterVolume(v: number): void {
    const { ctx, out } = this.ensure();
    out.gain.setValueAtTime(v, ctx.currentTime);
  }

  /** Decode a custom sound ahead of time so the first click isn't late. */
  preload(ref: SoundRef): void {
    if (ref.kind === "asset") void this.buffer(ref.assetId);
  }

  /** Silences this window only (e.g. when the OBS overlay plays the sounds instead). */
  muted = false;

  async play(ref: SoundRef | undefined, opts: PlayOptions = {}): Promise<void> {
    if (!ref || ref.kind === "none" || this.muted) return;
    const volume = opts.volume ?? 1;
    const rate = opts.rate ?? 1;
    if (volume <= 0) return;
    const { ctx, out } = this.ensure();
    const gain = ctx.createGain();
    gain.gain.value = volume;
    gain.connect(out);

    if (ref.kind === "asset") {
      const buf = await this.buffer(ref.assetId);
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      src.connect(gain);
      src.start();
      return;
    }
    this.synth(ref.name, ctx, gain, rate);
  }

  private buffer(assetId: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(assetId);
    if (!p) {
      const { ctx } = this.ensure();
      p = loadAssetBlob(assetId)
        .then((b) => (b ? b.arrayBuffer() : null))
        .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
        .catch((e) => { console.warn("Could not decode sound", e); return null; });
      this.buffers.set(assetId, p);
    }
    return p;
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  private synth(name: BuiltinSound, ctx: AudioContext, out: AudioNode, rate: number): void {
    const t = ctx.currentTime;
    const env = (node: AudioNode, peak: number, attack: number, decay: number, at = t) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
      node.connect(g);
      g.connect(out);
      return g;
    };
    const osc = (type: OscillatorType, freq: number, at = t, dur = 0.1) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, at);
      o.start(at);
      o.stop(at + dur + 0.05);
      return o;
    };
    const noise = (at = t, dur = 0.05) => {
      const s = ctx.createBufferSource();
      s.buffer = this.noiseBuffer(ctx);
      s.start(at, Math.random() * 0.5, dur + 0.05);
      return s;
    };

    switch (name) {
      case "tick": {
        const n = noise(t, 0.03);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 3200 * rate;
        bp.Q.value = 4;
        n.connect(bp);
        env(bp, 1.4, 0.001, 0.025);
        break;
      }
      case "wood": {
        const o = osc("sine", 820 * rate, t, 0.08);
        env(o, 0.9, 0.001, 0.06);
        const n = noise(t, 0.02);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 2000;
        n.connect(hp);
        env(hp, 0.3, 0.001, 0.012);
        break;
      }
      case "pop": {
        const o = osc("sine", 700 * rate, t, 0.06);
        o.frequency.exponentialRampToValueAtTime(180 * rate, t + 0.05);
        env(o, 0.9, 0.002, 0.05);
        break;
      }
      case "blip": {
        const o = osc("square", 1250 * rate, t, 0.03);
        env(o, 0.25, 0.001, 0.025);
        break;
      }
      case "whoosh": {
        const n = noise(t, 0.6);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = 1.2;
        bp.frequency.setValueAtTime(300, t);
        bp.frequency.exponentialRampToValueAtTime(2400, t + 0.45);
        n.connect(bp);
        env(bp, 0.9, 0.15, 0.4);
        break;
      }
      case "tada": {
        // Short pickup into a held major chord.
        const notes = [523.25, 659.25, 783.99, 1046.5];
        env(osc("triangle", 392 * rate, t, 0.12), 0.35, 0.005, 0.1);
        notes.forEach((f) => env(osc("triangle", f * rate, t + 0.12, 1.4), 0.22, 0.01, 1.3, t + 0.12));
        break;
      }
      case "fanfare": {
        const seq = [523.25, 659.25, 783.99, 1046.5];
        seq.forEach((f, i) => {
          const at = t + i * 0.12;
          const len = i === seq.length - 1 ? 0.9 : 0.14;
          env(osc("sawtooth", f * rate, at, len), 0.12, 0.01, len, at);
          env(osc("square", (f / 2) * rate, at, len), 0.05, 0.01, len, at);
        });
        break;
      }
      case "chime": {
        [1, 2.76, 5.4].forEach((m, i) => env(osc("sine", 880 * m * rate, t, 2), 0.3 / (i + 1), 0.002, 1.8));
        break;
      }
    }
  }
}

export const audio = new AudioEngine();

export function speak(text: string): void {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
