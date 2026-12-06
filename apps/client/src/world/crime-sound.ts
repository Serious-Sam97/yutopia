import { mixer } from "./audio";
import { playSample, sample } from "./sfx";

// (plan 153) The criminal's sounds: recordings already in public/sfx where one fits (no downloads: a lock's pin set is
// the revolver's cylinder seating at a higher pitch, the pick's snap a dry fire, the plug turning a bolt drawn, the
// starter's two coughs a car's own start cut short), the rest made here — the pick's strain (a creak: narrow noise,
// trembling), a till's drawer and its ching, the bag's rustle, the shop's alarm bell (struck partials, again and again,
// quieter with distance), the hotwire's spark, a heartbeat with a gun on me.

const fx = () => {
  const ctx = mixer.ctx;
  return ctx ? { ctx, out: mixer.buses.effects } : null;
};
function rec(name: string, gain: number, rate = 1, cut = 0) {
  const a = fx();
  if (!a) return;
  void sample(a.ctx, name).then((b) => {
    if (!b) return;
    const stop = playSample(a.ctx, b, { gain, rate, out: a.out });
    if (cut > 0) setTimeout(() => stop(0.06), cut * 1000);
  });
}
/** (plan 170 phase 17) a CC0 recording of the criminal's (public/sfx/crime, CREDITS.md: found by
 *  tools/sfx-crime-search.mjs) — one of a slot's `n` takes — if it's there, else what was made here before it
 *  (`stand`); `cut` s: only its start */
function take(slot: string, n: number, gain: number, stand: () => void, rate = 1, cut = 0) {
  const a = fx();
  if (!a) return;
  void sample(a.ctx, `crime/${slot}-${1 + Math.floor(Math.random() * n)}`).then((b) => {
    if (!b) return stand();
    const stop = playSample(a.ctx, b, { gain, rate, out: a.out });
    if (cut > 0) setTimeout(() => stop(0.08), cut * 1000);
  });
}
let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = b;
  return b;
}
/** a burst of filtered noise: `f` its middle, `q` how narrow, `dur` s, `gain` */
function hiss(f: number, q: number, dur: number, gain: number, at = 0, type: BiquadFilterType = "bandpass") {
  const a = fx();
  if (!a) return;
  const { ctx, out } = a;
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = type;
  bp.frequency.value = f;
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(g).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}
/** a struck tone: partials decaying */
function strike(f: number, partials: readonly number[], dur: number, gain: number, at = 0) {
  const a = fx();
  if (!a) return;
  const { ctx, out } = a;
  const t = ctx.currentTime + at;
  for (const [i, k] of partials.entries()) {
    const o = ctx.createOscillator();
    o.frequency.value = f * k;
    const g = ctx.createGain();
    const level = gain / (i + 1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur / (1 + i * 0.4));
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

// ── the lock ──
/** a pin set: a small click */
export const pinSet = () =>
  take(
    "pin",
    1,
    0.5,
    () => {
      rec("guns/revolver-in-1", 0.32, 2.1);
      strike(3100, [1, 2.7], 0.05, 0.05);
    },
    1.25 + Math.random() * 0.15,
  );
/** the pick's tension against a pin: a creak that trembles, louder as it strains (0 off … 1 about to snap) */
let creak: { src: AudioBufferSourceNode; g: GainNode; lfo: OscillatorNode } | null = null;
export function strain(k: number) {
  const a = fx();
  if (!a) return;
  const { ctx, out } = a;
  if (k <= 0.02) {
    if (creak) creak.g.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    return;
  }
  if (!creak) {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1450;
    bp.Q.value = 18;
    const g = ctx.createGain();
    g.gain.value = 0;
    // (the creak's shudder: its pitch trembling)
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 23;
    const depth = ctx.createGain();
    depth.gain.value = 180;
    lfo.connect(depth).connect(bp.frequency);
    src.connect(bp).connect(g).connect(out);
    src.start();
    lfo.start();
    creak = { src, g, lfo };
  }
  creak.g.gain.setTargetAtTime(0.05 + k * 0.32, ctx.currentTime, 0.05);
}
export function strainOff() {
  if (!creak) return;
  const c = creak;
  creak = null;
  try {
    c.g.gain.value = 0;
    c.src.stop();
    c.lfo.stop();
  } catch {}
}
/** the pick snapped */
export const snap = () =>
  take("bend", 3, 0.7, () => {
    rec("guns/rifle-dry-1", 0.5, 1.8);
    hiss(5200, 3, 0.07, 0.25);
  });
/** the plug turns: open */
export const turn = () => take("plug", 2, 0.7, () => rec("guns/sniper-bolt-open-1", 0.45, 1.25));

// ── the hotwire ──
/** a beat: the wires stripped (a rustle and a snip), a cough of the starter (a car's start cut short), the catch */
export function wireBeatSound(beat: "strip" | "cough1" | "cough2" | "catch") {
  if (beat === "strip") {
    hiss(3800, 1.2, 0.18, 0.12);
    hiss(6000, 4, 0.04, 0.16, 0.16);
  } else if (beat === "cough1" || beat === "cough2") {
    // (a starter turning a dead engine, its first half second)
    const rate = beat === "cough1" ? 0.95 : 1.02;
    take("starter", 1, 0.6, () => rec("cars/start-four-a1", 0.5, rate, 0.42), rate, 0.5);
  } else rec("cars/start-four-a1", 0.55, 1);
}
/** let go: a spark off the bared wires */
export const spark = () =>
  take(
    "spark",
    1,
    0.6,
    () => {
      hiss(7000, 2, 0.05, 0.22);
      hiss(4200, 2, 0.04, 0.16, 0.05);
    },
    0.9 + Math.random() * 0.3,
  );

// ── the robbery ──
/** the till's drawer out and its bell */
export const till = () =>
  take("drawer", 2, 0.7, () => {
    hiss(900, 0.8, 0.22, 0.12, 0, "lowpass");
    strike(2350, [1, 1.5, 2.2], 0.6, 0.11, 0.18);
  });
/** cash pushed into the bag: a rustle — and now and then the coins after it */
export const rustle = () => {
  hiss(2600 + Math.random() * 1200, 0.7, 0.14 + Math.random() * 0.1, 0.07);
  if (Math.random() < 0.2) take("coins", 1, 0.3, () => {}, 0.95 + Math.random() * 0.15, 0.7);
};
/** (plan 170 phase 17) the sack zipped shut, the till emptied */
export const zip = () => take("zip", 1, 0.6, () => hiss(3400, 1.5, 0.3, 0.12));
/** notes counted over: the fence's, Dino's */
export const notes = () => take("notes", 1, 0.45, () => rustle(), 1, 1.6);
/** the drill on a safe, for as long as it takes (`ms`); the stop: `drillOff` */
let drilling: ((fade?: number) => void) | null = null;
let drillN = 0;
export function drill(ms: number) {
  const a = fx();
  if (!a) return;
  drillOff();
  const n = ++drillN;
  void sample(a.ctx, "crime/drill").then((b) => {
    if (!b || n !== drillN) return;
    drilling = playSample(a.ctx, b, { gain: 0.55, loop: true, fadeIn: 0.15, out: a.out });
    setTimeout(() => n === drillN && drillOff(), ms);
  });
}
export function drillOff() {
  drillN++;
  drilling?.(0.25);
  drilling = null;
}
/** the shed: its door rolled up for a car (`k` how loud, by how far), then — inside — the wrench on its wheels and a
 *  door dropped on the concrete */
export const rollUp = (k = 1) =>
  k > 0.02 && take("rollup", 1, 0.8 * k, () => hiss(240, 0.6, 1.6, 0.3 * k, 0, "lowpass"));
export function stripped(k = 1) {
  if (k <= 0.02) return;
  for (const [i, at] of [0, 900, 2100].entries())
    setTimeout(() => take("wrench", 3, 0.3 * k, () => {}, 0.95 + i * 0.05), at);
  setTimeout(() => take("doordrop", 3, 0.4 * k, () => {}), 3400);
}
/** the shop's alarm bell: a burst of strikes from (x, y), heard from (mx, my) */
export function bellRing(d: number) {
  const k = Math.max(0, 1 - d / 90);
  if (k <= 0.02) return;
  for (let i = 0; i < 6; i++) strike(1180, [1, 2.76, 5.4], 0.18, 0.14 * k, i * 0.075);
}

// ── a gun on me ──
export const heartbeat = () =>
  take("heart", 1, 0.8, () => {
    strike(52, [1, 2], 0.18, 0.5);
    strike(46, [1, 2], 0.16, 0.36, 0.22);
  });

// ── (plan 170 phase 7) the lock's other feels, the window ──
/** a security pin's false set: a deeper click */
export const falseSet = () =>
  take(
    "pin",
    1,
    0.6,
    () => {
      rec("guns/revolver-in-1", 0.4, 1.35);
      strike(1500, [1, 2.2], 0.08, 0.07);
    },
    0.72,
  );
/** a pin pushed past, or one that dropped: a dull tick */
export const pinDrop = () => strike(900, [1, 1.9], 0.06, 0.05);
/** a springy pin, a stiff one: barely there */
export const pinFeel = (stiff: boolean) => strike(stiff ? 2300 : 4200, [1], stiff ? 0.03 : 0.015, 0.02);
/** a window broken with a gun's butt */
export const glass = () =>
  take("glass", 1, 0.9, () => {
    rec("guns/rifle-dry-1", 0.7, 0.9);
    hiss(6400, 2, 0.32, 0.5);
    hiss(3200, 4, 0.2, 0.9);
  });

/** (plan 170 phase 9) the burner buzzing on a text: two short rattles */
export const buzz = () => {
  hiss(180, 6, 0.16, 0.22, 0, "lowpass");
  hiss(180, 6, 0.16, 0.22, 0.26, "lowpass");
};
