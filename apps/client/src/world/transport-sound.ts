"use client";

import { mixer } from "./audio";
import { noiseBuffer, ready } from "./foley";
import { playSample, sample } from "./sfx";

// (docs/plan/151-transport-quality.md, phase 8) Transport's sounds: what's in the repo's CC0 recordings where one fits
// (a box set down: the cars' light knocks; the trolley: their rattles; a back-in's beeper; the roll-up door: a truck's
// door; the register: the lift's chime), the rest synthesized like plan 150's (no recordings downloaded — the wanted
// ones are in the plan's Left): a lift's scuff, a knock at the door and its bell, the meter's click, air brakes and a
// bus kneeling, its doors' hiss.

export type TransportSound =
  | "thud"
  | "lift"
  | "knock"
  | "bell"
  | "chime"
  | "rattle"
  | "rollup"
  | "airbrake"
  | "meter"
  | "kneel"
  | "doors"
  | "beep";

function hiss(ctx: AudioContext, f: number, q: number, at: number, len: number, peak: number, f1 = f) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(f, at);
  if (f1 !== f) bp.frequency.exponentialRampToValueAtTime(f1, at + len);
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + Math.min(0.02, len / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  s.connect(bp).connect(g).connect(mixer.buses.effects);
  s.start(at, Math.random());
  s.stop(at + len + 0.05);
}
function tone(ctx: AudioContext, type: OscillatorType, f: number, at: number, len: number, peak: number, f1 = f) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(mixer.buses.effects);
  o.start(at);
  o.stop(at + len + 0.05);
}
/** a recording if it's there, else the stand-in */
function rec(ctx: AudioContext, names: string[], gain: number, rate: number, stand: () => void) {
  const name = names[Math.floor(Math.random() * names.length)];
  void sample(ctx, name).then((b) => {
    if (b) playSample(ctx, b, { gain, rate, out: mixer.buses.effects });
    else stand();
  });
}

/** One of Transport's sounds, now; `gain` for how near it is (nothing when the sound isn't running yet). */
export function transportSound(kind: TransportSound, gain = 1) {
  const ctx = ready();
  if (!ctx || gain <= 0.01) return;
  const t = ctx.currentTime;
  const k = Math.min(1, gain);
  switch (kind) {
    case "thud":
      // a box set down, knocked in the back: the cars' light knock, pitched down — cardboard and wood, not steel
      rec(
        ctx,
        ["cars/hit-light-a1", "cars/hit-light-b1", "cars/hit-light-c1"],
        0.35 * k,
        0.62 + Math.random() * 0.1,
        () => {
          tone(ctx, "sine", 110, t, 0.16, 0.2 * k, 60);
          hiss(ctx, 420, 1.2, t, 0.09, 0.12 * k);
        },
      );
      break;
    case "lift":
      // hands on cardboard, a scuff up from the knees
      hiss(ctx, 900, 0.9, t, 0.22, 0.05 * k, 1500);
      hiss(ctx, 2400, 2, t + 0.12, 0.08, 0.03 * k);
      break;
    case "knock":
      // three raps on a door
      for (let i = 0; i < 3; i++) {
        tone(ctx, "sine", 180, t + i * 0.19, 0.09, 0.22 * k, 120);
        hiss(ctx, 700, 2.5, t + i * 0.19, 0.05, 0.12 * k);
      }
      break;
    case "bell":
      // a door's two-note bell
      tone(ctx, "sine", 784, t, 0.7, 0.07 * k);
      tone(ctx, "sine", 622, t + 0.42, 0.9, 0.07 * k);
      break;
    case "chime":
      rec(ctx, ["lift/chime"], 0.25 * k, 1.25, () => {
        tone(ctx, "sine", 1568, t, 0.6, 0.05 * k);
        tone(ctx, "sine", 2093, t + 0.08, 0.6, 0.04 * k);
      });
      break;
    case "rattle":
      rec(ctx, ["cars/rattle-a", "cars/rattle-b", "cars/rattle-c"], 0.18 * k, 1.4, () => {
        for (let i = 0; i < 4; i++) hiss(ctx, 2000 + Math.random() * 1500, 3, t + i * 0.06, 0.04, 0.03 * k);
      });
      break;
    case "rollup":
      // a roll-up door: slats over the drum, a long ratchety sweep — and the truck's door's latch
      for (let i = 0; i < 14; i++) hiss(ctx, 1400 + i * 40, 4, t + i * 0.07, 0.05, 0.04 * k);
      hiss(ctx, 500, 0.7, t, 1.1, 0.05 * k, 900);
      rec(ctx, ["cars/door-truck-c1", "cars/door-truck-c2"], 0.25 * k, 0.9, () => {});
      break;
    case "airbrake":
      // air let out: a sharp pssht
      hiss(ctx, 3800, 0.8, t, 0.7, 0.12 * k, 2400);
      break;
    case "meter":
      tone(ctx, "square", 2400, t, 0.02, 0.03 * k);
      hiss(ctx, 5200, 6, t, 0.02, 0.03 * k);
      break;
    case "kneel":
      // a bus kneeling at the kerb: air out, its suspension settling
      hiss(ctx, 2600, 0.8, t, 1.2, 0.09 * k, 900);
      tone(ctx, "sine", 70, t + 0.2, 0.9, 0.08 * k, 55);
      break;
    case "doors":
      // the folding doors' hiss and their thump open
      hiss(ctx, 3000, 1, t, 0.45, 0.08 * k, 1800);
      tone(ctx, "sine", 95, t + 0.42, 0.12, 0.12 * k, 70);
      break;
    case "beep":
      rec(ctx, ["cars/reverse-beep-a", "cars/reverse-beep-b"], 0.2 * k, 1, () =>
        tone(ctx, "square", 1100, t, 0.22, 0.03 * k),
      );
      break;
  }
}
