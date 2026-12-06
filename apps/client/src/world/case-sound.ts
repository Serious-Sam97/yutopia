import { mixer } from "./audio";
import { playSample, sample } from "./sfx";

// (plan 149, plan 155 phase 6) The detective's sounds. No new recordings tonight (the house rules: nothing downloaded —
// the wanted CC0 ones are listed in plan 155's Progress): the game's own (public/sfx — wings, ice cracks pitched down
// for wood, drips, gasps, a thud) where one fits, the rest made here — the clue's chime, the find's sting, a client's
// ring, the dusting brush, the UV's hum, each creature's rhyme hummed as a motif.

const ctxOf = () => {
  try {
    return mixer.ensure();
  } catch {
    return null;
  }
};
const fx = () => mixer.buses.effects;

// (plan 172 phase 17) CC0 recordings of the detective's own (public/sfx/detective, CREDITS.md: found by
// tools/sfx-detective-search.mjs, cut by tools/sfx-weather.mjs): the meter's tick, a tape's hiss, a radio between
// stations, a lamp's glass, the lair's bed, wings, held under, a whisper, dragged, the stamp, the cage's gate, a rope
// cut. A slot's take if it's there, else what was made here before it (`stand`).
const TAKES = {
  geiger: 6,
  bulb: 1,
  wings: 1,
  under: 2,
  whisper: 1,
  drag: 3,
  stamp: 1,
  gate: 1,
  rope: 1,
  tape: 0,
  static: 0,
  drone: 0,
} as const;
export type RecSlot = keyof typeof TAKES;
/** One of a slot's takes (a bed — tape, static, drone — for `len` s, faded in and out); `pan` −1 … 1 */
export function recorded(
  slot: RecSlot,
  o: { gain?: number; rate?: number; pan?: number; len?: number; stand?: () => void } = {},
) {
  const ctx = ctxOf();
  if (!ctx) return;
  const n = TAKES[slot];
  const name = n ? `detective/${slot}-${1 + Math.floor(Math.random() * n)}` : `detective/${slot}`;
  void sample(ctx, name).then((b) => {
    if (!b) return o.stand?.();
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    p.connect(fx());
    const bed = n === 0;
    const stop = playSample(ctx, b, {
      gain: o.gain ?? 0.5,
      rate: o.rate ?? 1,
      out: p,
      loop: bed,
      fadeIn: bed ? 0.4 : undefined,
    });
    if (bed || o.len) setTimeout(() => stop(bed ? 0.8 : 0.1), (o.len ?? 3) * 1000);
  });
}

function tone(freqs: [number, number][], vol: number, len: number, type: OscillatorType = "sine") {
  const ctx = ctxOf();
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const [f, dt] of freqs) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t + dt);
    g.gain.linearRampToValueAtTime(vol, t + dt + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dt + len);
    o.connect(g).connect(fx());
    o.start(t + dt);
    o.stop(t + dt + len + 0.05);
  }
}
/** L.A. Noire's chime near a clue (`k` 0 far … 1 on it) */
export const chime = (k: number) =>
  tone(
    [
      [1318.5, 0],
      [1975.5, 0.08],
      [2637, 0.16],
    ],
    0.03 + 0.05 * k,
    0.6,
  );
/** A clue found */
export const sting = () =>
  tone(
    [
      [392, 0],
      [523.3, 0.1],
      [784, 0.2],
      [1046.5, 0.32],
    ],
    0.07,
    1.1,
    "triangle",
  );
/** A client's call (the phone's double ring) */
export const ring = (n: number) => {
  for (let i = 0; i < n; i++)
    tone(
      [
        [880, i * 0.4],
        [1108.7, i * 0.4 + 0.12],
      ],
      0.05,
      0.3,
    );
};

/** Noise, shaped: the brush's strokes, a breath */
function noise(ctx: AudioContext, len: number): AudioBuffer {
  const b = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * len)), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
/** The fingerprint kit's brush: three soft strokes of powder (`at`: seconds from now) */
export function brush(strokes = 3) {
  const ctx = ctxOf();
  if (!ctx) return;
  const buf = noise(ctx, 0.3);
  for (let i = 0; i < strokes; i++) {
    const t = ctx.currentTime + i * 0.36;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2600, t);
    bp.frequency.linearRampToValueAtTime(4200, t + 0.25);
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    src.connect(bp).connect(g).connect(fx());
    src.start(t);
    src.stop(t + 0.3);
  }
}
// (plan 172 phase 17, the part made here — no recordings fetched) The crouch before a lunge or a grasp: a hiss that
// rises (its tell, apart from a blow's wind-up); the theory committed: a stamp; the cage: its door and a cylinder shut.
/** Its tell: `d` how far (m), `pan` −1 left … 1 right, `ms` how long it crouches */
export function tell(d: number, pan: number, ms = 700) {
  const ctx = ctxOf();
  if (!ctx || d > 40) return;
  const len = Math.max(0.3, ms / 1000);
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx, len + 0.1);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 2.2;
  bp.frequency.setValueAtTime(900, t);
  bp.frequency.exponentialRampToValueAtTime(5200, t + len);
  const g = ctx.createGain();
  const k = Math.max(0, 1 - d / 40);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.22 * k * k + 0.0001, t + len * 0.9);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.08);
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  src.connect(bp).connect(g).connect(p).connect(fx());
  src.start(t);
  src.stop(t + len + 0.1);
}
/** (plan 172 phase 8, the rest) Nearer its lair: a radio's hiss, thicker each band (1 … 3) */
export function hiss(band: number) {
  recorded("static", { gain: 0.05 + band * 0.05, len: 1.4 + band * 0.6, stand: () => hissMade(band) });
  // (the lair's bed under it, at the last band)
  if (band >= 3) recorded("drone", { gain: 0.22, len: 9 });
}
function hissMade(band: number) {
  const ctx = ctxOf();
  if (!ctx) return;
  const len = 1.2 + band * 0.5;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx, len + 0.1);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 0.8;
  bp.frequency.setValueAtTime(2600, t);
  bp.frequency.linearRampToValueAtTime(1500 + band * 300, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.03 + band * 0.025, t + 0.25);
  // (it comes and goes, as a set between stations does)
  g.gain.setValueAtTime(0.012 + band * 0.01, t + len * 0.45);
  g.gain.exponentialRampToValueAtTime(0.03 + band * 0.025, t + len * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(bp).connect(g).connect(fx());
  src.start(t);
  src.stop(t + len + 0.1);
}
/** The theory committed: the board closed — a stamp, twice, low */
export function commit() {
  recorded("stamp", { gain: 0.7, stand: commitMade });
}
function commitMade() {
  tone(
    [
      [82, 0],
      [61, 0.02],
      [82, 0.34],
      [55, 0.36],
    ],
    0.16,
    0.5,
    "triangle",
  );
}
/** The cage: its door drawn, a cylinder swung shut */
export function cage() {
  recorded("gate", { gain: 0.5, stand: cageMade });
}
function cageMade() {
  const ctx = ctxOf();
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx, 0.5);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(700, t);
  bp.frequency.linearRampToValueAtTime(1500, t + 0.4);
  bp.Q.value = 6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.09, t + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  src.connect(bp).connect(g).connect(fx());
  src.start(t);
  src.stop(t + 0.5);
  tone(
    [
      [2400, 0.5],
      [1700, 0.52],
      [3100, 0.74],
    ],
    0.08,
    0.07,
    "square",
  );
}
/** A pin pushed into the corkboard */
export function pinThud() {
  const ctx = ctxOf();
  if (!ctx) return;
  void sample(ctx, "animals/thud-1").then((b) => {
    if (b) playSample(ctx, b, { gain: 0.18, rate: 1.9, out: fx() });
    else tone([[180, 0]], 0.08, 0.08, "square");
  });
}

// ── the UV's hum, while it's on ──
let hum: { stop: () => void } | null = null;
export function uvHum(on: boolean) {
  if (!on) {
    hum?.stop();
    hum = null;
    return;
  }
  if (hum) return;
  const ctx = ctxOf();
  if (!ctx) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.018, t + 0.3);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 900;
  const os = [120, 240, 361].map((f, i) => {
    const o = ctx.createOscillator();
    o.type = i === 0 ? "sawtooth" : "sine";
    o.frequency.value = f;
    o.connect(lp);
    o.start(t);
    return o;
  });
  lp.connect(g).connect(fx());
  hum = {
    stop: () => {
      const n = ctx.currentTime;
      g.gain.cancelScheduledValues(n);
      g.gain.setValueAtTime(g.gain.value, n);
      g.gain.linearRampToValueAtTime(0.0001, n + 0.2);
      for (const o of os) o.stop(n + 0.25);
    },
  };
}

// ── each rhyme hummed: a little motif, a voice made of a triangle through a vowel's two formants ──
const MOTIF: Record<string, number[]> = {
  shadowed: [62, 65, 64, 62, 57, 62],
  hollow: [57, 60, 59, 57, 52, 57, 55],
  moth: [69, 67, 65, 67, 64],
  drowned: [64, 62, 60, 59, 60, 55],
};
const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** The rhyme's motif, hummed (`gain` 0–1: an omen's is faint) */
export function motif(kind: string, gain = 1, pan = 0) {
  const ctx = ctxOf();
  const notes = MOTIF[kind];
  if (!ctx || !notes) return;
  const t0 = ctx.currentTime + 0.05;
  const out = ctx.createStereoPanner();
  out.pan.value = Math.max(-1, Math.min(1, pan));
  out.connect(fx());
  notes.forEach((n, i) => {
    const t = t0 + i * 0.42;
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(midi(n), t);
    // (a hum wavers)
    o.frequency.linearRampToValueAtTime(midi(n) * 1.004, t + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.045 * gain, t + 0.06);
    g.gain.setValueAtTime(0.045 * gain, t + 0.32);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    for (const [f, q] of [
      [420, 4],
      [900, 6],
    ]) {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f;
      bp.Q.value = q;
      o.connect(bp).connect(g);
    }
    g.connect(out);
    o.start(t);
    o.stop(t + 0.55);
  });
}

// ── the creatures' voices (world/creatures.ts): the game's recordings, pitched to them ──
type Event = "near" | "windup" | "hurt" | "die" | "emerge";
const VOICE: Record<string, Partial<Record<Event, { name: string[]; rate: number; gain: number }>>> = {
  hollow: {
    near: { name: ["water/ice-crack-1", "water/ice-crack-3", "water/ice-crack-5"], rate: 0.55, gain: 0.35 },
    windup: { name: ["animals/bear-angry-1", "animals/bear-angry-2"], rate: 0.72, gain: 0.5 },
    hurt: { name: ["water/ice-crack-2", "water/ice-crack-4"], rate: 0.5, gain: 0.55 },
    die: { name: ["animals/bear-angry-3"], rate: 0.55, gain: 0.55 },
    emerge: { name: ["water/ice-crack-6"], rate: 0.45, gain: 0.6 },
  },
  moth: {
    near: { name: ["animals/wings-large-1", "animals/wings-large-2", "animals/wings-large-3"], rate: 0.8, gain: 0.45 },
    windup: { name: ["animals/wings-large-2"], rate: 0.65, gain: 0.7 },
    hurt: { name: ["animals/bat-call-1", "animals/bat-call-2"], rate: 0.45, gain: 0.45 },
    die: { name: ["animals/bat-call-3"], rate: 0.35, gain: 0.5 },
    emerge: { name: ["animals/wings-large-3"], rate: 0.7, gain: 0.6 },
  },
  drowned: {
    near: { name: ["water/drip-body"], rate: 1, gain: 0.35 },
    windup: { name: ["water/gasp-woman-1", "water/gasp-woman-3"], rate: 0.8, gain: 0.5 },
    hurt: { name: ["water/breathless-woman-1", "water/breathless-woman-3"], rate: 0.78, gain: 0.45 },
    die: { name: ["water/bubbles-2"], rate: 0.7, gain: 0.6 },
    emerge: { name: ["water/climb-out-1"], rate: 0.85, gain: 0.6 },
  },
};
// (plan 172, what was left) Their own recordings (CC0, public/sfx/detective): the Hollow's wood groaning, the
// Moth's shriek, the Drowned's throat, the Shadowed's breath — played first, the pitched ones above the stand-ins
const G = ["detective/groan-a1", "detective/groan-b1"];
const B = [
  "detective/breath-b1",
  "detective/breath-b2",
  "detective/breath-b3",
  "detective/breath-b4",
  "detective/breath-b5",
];
const OWN: Record<string, Partial<Record<Event, { name: string[]; rate: number; gain: number }>>> = {
  hollow: {
    windup: { name: G, rate: 0.8, gain: 0.6 },
    die: { name: G, rate: 0.55, gain: 0.65 },
    emerge: { name: G, rate: 0.65, gain: 0.6 },
  },
  moth: {
    hurt: { name: ["detective/shriek-a1"], rate: 0.8, gain: 0.4 },
    die: { name: ["detective/shriek-b1"], rate: 0.9, gain: 0.5 },
  },
  drowned: {
    near: { name: ["detective/gurgle-1"], rate: 0.7, gain: 0.4 },
    die: { name: ["detective/gurgle-1"], rate: 0.5, gain: 0.6 },
  },
  shadowed: {
    near: { name: B, rate: 0.85, gain: 0.4 },
    windup: { name: ["detective/breath-a1"], rate: 0.9, gain: 0.55 },
    hurt: { name: B, rate: 1.15, gain: 0.5 },
    die: { name: ["detective/breath-a1"], rate: 0.6, gain: 0.6 },
    emerge: { name: ["detective/breath-a1"], rate: 0.75, gain: 0.5 },
  },
};
/** A creature's sound: `d` how far (m), `pan` −1 left … 1 right */
export function voice(kind: string, ev: Event, d: number, pan: number, stand = false) {
  const own = stand ? undefined : OWN[kind]?.[ev];
  const v = own ?? VOICE[kind]?.[ev];
  const ctx = ctxOf();
  if (!v || !ctx || d > 45) return;
  const name = v.name[Math.floor(Math.random() * v.name.length)];
  const k = Math.max(0, 1 - d / 45);
  void sample(ctx, name).then((b) => {
    if (!b) return own ? voice(kind, ev, d, pan, true) : undefined;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(fx());
    playSample(ctx, b, { gain: v.gain * k * k, rate: v.rate * (0.95 + Math.random() * 0.1), out: p });
  });
}

/** (F5b) An omen's sound: a breath behind you, wood cracking far off */
export function omenSound(kind: "crack" | "breath", pan: number) {
  const ctx = ctxOf();
  if (!ctx) return;
  const name = kind === "crack" ? `water/ice-crack-${1 + Math.floor(Math.random() * 6)}` : "water/breathless-woman-2";
  void sample(ctx, name).then((b) => {
    if (!b) return;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(fx());
    playSample(ctx, b, { gain: kind === "crack" ? 0.12 : 0.08, rate: kind === "crack" ? 0.5 : 0.7, out: p });
  });
}
