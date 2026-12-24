import { rng } from "./geometry";

type Kind = "snap" | "miss" | "drop" | "pick";
type Noise = { type: string; f: number; q?: number; d: number; at?: number; a: number };
// Sounds are synthesized sample by sample: a very short burst of noise plus a few fast-decaying
// cardboard resonances.
function biquad(type: string, f: number, q: number, sampleRate: number) {
  const w = (2 * Math.PI * Math.min(f, sampleRate * 0.45)) / sampleRate,
    cs = Math.cos(w),
    al = Math.sin(w) / (2 * q),
    a0 = 1 + al;
  let b0: number, b1: number, b2: number;
  if (type === "lp") {
    b0 = b2 = (1 - cs) / 2;
    b1 = 1 - cs;
  } else if (type === "hp") {
    b0 = b2 = (1 + cs) / 2;
    b1 = -1 - cs;
  } else {
    b0 = al;
    b1 = 0;
    b2 = -al;
  }
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  return (x: number) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * cs * y1 - (1 - al) * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}
function synth(kind: Kind, variant: number, sampleRate: number) {
  const random = rng(variant * 977 + kind.length * 131 + kind.charCodeAt(0)),
    vary = (a: number, p: number) => a * (1 + (random() * 2 - 1) * p);
  const out = new Float32Array(Math.ceil(sampleRate * 0.16));
  const hit = (t0: number, amp: number, noise: Noise, modes: number[][]) => {
    const f = biquad(noise.type, vary(noise.f, 0.15), noise.q || 0.7, sampleRate),
      resonances = modes.map(([fr, d, a]) => ({
        w: (2 * Math.PI * vary(fr, 0.12)) / sampleRate,
        d: (vary(d, 0.2) * sampleRate) / 1000,
        a: vary(a, 0.2),
      }));
    const n0 = Math.round((t0 * sampleRate) / 1000),
      dn = (noise.d * sampleRate) / 1000,
      at = ((noise.at || 0.25) * sampleRate) / 1000;
    for (let i = 0; n0 + i < out.length; i++) {
      let v = f(random() * 2 - 1) * noise.a * Math.exp(-i / dn);
      for (const m of resonances) v += Math.sin(m.w * i) * m.a * Math.exp(-i / m.d);
      out[n0 + i] += v * amp * Math.min(1, i / at);
    }
  };
  if (kind === "snap") {
    const gap = vary(9.5, 0.3);
    const n = { type: "hp", f: 2100, d: 2.2, a: 0.95 };
    hit(0, 0.5, n, [
      [1500, 5, 0.35],
      [2700, 3, 0.25],
    ]);
    hit(gap, 1, n, [
      [1120, 8, 0.5],
      [2250, 4.5, 0.32],
      [430, 12, 0.5],
      [195, 16, 0.4],
    ]);
  } else if (kind === "drop") {
    hit(0, 0.9, { type: "lp", f: 2400, d: 7, a: 1.7, at: 0.7 }, [
      [190, 20, 0.42],
      [430, 13, 0.4],
      [820, 7, 0.3],
    ]); // Phone speakers can only reproduce the body of the sound above 400 Hz
    hit(vary(14, 0.35), 0.4, { type: "bp", f: 1500, d: 6, a: 1.6, at: 0.5 }, [[420, 9, 0.3]]);
  } else if (kind === "miss") {
    hit(0, 0.85, { type: "lp", f: 1150, d: 10, a: 1.9, at: 1.2 }, [
      [300, 16, 0.35],
      [560, 12, 0.42],
    ]);
    hit(vary(36, 0.2), 0.6, { type: "lp", f: 950, d: 12, a: 1.9, at: 1.6 }, [[470, 14, 0.4]]);
  } else if (kind === "pick") {
    hit(0, 0.8, { type: "bp", f: 2700, d: 15, a: 1.8, at: 7, q: 0.6 }, []);
    hit(vary(17, 0.3), 0.45, { type: "bp", f: 1700, d: 5, a: 1.5, at: 0.6 }, [[760, 5, 0.25]]);
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const g = { snap: 0.95, drop: 0.7, miss: 0.62, pick: 0.3 }[kind] / peak,
    fadeSamples = (sampleRate * 0.02) | 0;
  for (let i = 0; i < out.length; i++) out[i] *= g * Math.min(1, (out.length - i) / fadeSamples);
  return out;
}
export function haptic(ms: number) {
  try {
    return navigator.vibrate?.(ms) ?? false;
  } catch {
    return false;
  }
}

export class Sound {
  private context?: AudioContext;
  private master?: GainNode;
  private noiseBuffer?: AudioBuffer;
  private variants = new Map<Kind, AudioBuffer[]>();
  private last = new Map<Kind, number>();
  constructor(private prefs: { sound: boolean }) {}
  apply() {
    if (this.master)
      this.master.gain.setTargetAtTime(
        this.prefs.sound ? 0.7 : 0,
        this.master.context.currentTime,
        0.01,
      );
  }
  wake() {
    if (!this.prefs.sound || (navigator.userActivation && !navigator.userActivation.hasBeenActive))
      return;
    try {
      if (!this.context) {
        const context = new AudioContext({ latencyHint: "interactive" });
        this.master = context.createGain();
        this.master.connect(context.destination);
        this.context = context;
        this.apply();
      }
      if (this.context.state !== "running") void this.context.resume().catch(() => {});
      return this.context;
    } catch {
      return;
    }
  }
  play(kind: Kind, speed = 0.5, mass = 1, snapMs = 0) {
    const audio = this.wake();
    if (!audio || !this.master) return;
    let samples = this.variants.get(kind);
    if (!samples) {
      samples = Array.from({ length: 6 }, (_, i) => {
        const data = synth(kind, i + 1, audio.sampleRate);
        const buffer = audio.createBuffer(1, data.length, audio.sampleRate);
        buffer.copyToChannel(data, 0);
        return buffer;
      });
      this.variants.set(kind, samples);
    }
    let index: number;
    do index = Math.floor(Math.random() * 6);
    while (index === this.last.get(kind));
    this.last.set(kind, index);
    const source = audio.createBufferSource(),
      filter = audio.createBiquadFilter(),
      gain = audio.createGain();
    const weight = Math.log2(Math.max(1, mass));
    source.buffer = samples[index];
    source.playbackRate.value =
      (1 - 0.035 * weight) * (0.97 + Math.random() * 0.06) * (0.95 + 0.1 * speed);
    filter.type = "lowpass";
    filter.frequency.value = 2600 + 11000 * speed;
    gain.gain.value = Math.min(1, (0.42 + 0.58 * speed) * (1 + 0.06 * weight));
    source.connect(filter).connect(gain).connect(this.master);
    const latency = audio.outputLatency || audio.baseLatency || 0;
    const delay =
      kind === "drop" ? 0.035 : kind === "miss" ? 0.02 : Math.max(0, snapMs / 1000 - latency);
    source.start(audio.currentTime + delay);
  }
  private noise(
    frequency: number,
    q: number,
    volume: number,
    duration: number,
    delay: number,
    end?: number,
  ) {
    const audio = this.wake();
    if (!audio) return;
    if (!this.noiseBuffer) {
      this.noiseBuffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const samples = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = audio.createBufferSource(),
      filter = audio.createBiquadFilter(),
      gain = audio.createGain(),
      start = audio.currentTime + delay;
    source.buffer = this.noiseBuffer;
    source.loop = true;
    filter.type = end ? "lowpass" : "bandpass";
    filter.frequency.setValueAtTime(frequency, start);
    if (end) filter.frequency.exponentialRampToValueAtTime(end, start + duration);
    filter.Q.value = q;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start(start, Math.random() * 0.7);
    source.stop(start + duration + 0.02);
  }
  crack() {
    for (let i = 0; i < 14; i++)
      this.noise(1800 + Math.random() * 2400, 2, 0.16, 0.03, Math.random() * 0.32);
  }
  burst() {
    this.noise(260, 0.5, 0.5, 0.32, 0, 90);
    for (let i = 0; i < 26; i++)
      this.noise(1200 + Math.random() * 2600, 1.4, 0.1, 0.03, 0.75 + Math.random() * 0.75);
  }
  done() {
    this.play("snap", 1);
    const audio = this.wake();
    if (!audio) return;
    for (const [i, frequency] of [150, 392, 494, 587].entries()) {
      const note = audio.createOscillator(),
        gain = audio.createGain();
      const start = audio.currentTime + (i ? 0.2 + (i - 1) * 0.09 : 0);
      note.frequency.setValueAtTime(frequency, start);
      if (i === 0) {
        note.frequency.exponentialRampToValueAtTime(frequency * 0.7, start + 0.12);
        gain.gain.setValueAtTime(0.3, start);
      } else {
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.05, start + 0.25);
      }
      gain.gain.exponentialRampToValueAtTime(0.0001, start + (i ? 2.2 : 0.12));
      note.connect(gain).connect(audio.destination);
      note.start(start);
      note.stop(start + (i ? 2.3 : 0.14));
    }
  }
}
