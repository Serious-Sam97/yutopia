"use client";

import { mixer } from "./audio";
import { noiseBuffer, ready } from "./foley";

// (docs/plan/150-jobs-core-quality.md, phase 7) The money's and the jobs' sounds, synthesized like the rest (no
// recordings downloaded — wanted ones listed in the plan's Left): a pay chime, cash picked up (notes riffled), the
// promotion's sting, the hire's stamp, the clinic's monitor on waking, the ATM's keys and its note dispenser.

export type JobSound = "pay" | "cash" | "promoted" | "hired" | "monitor" | "atmKey" | "atmNotes" | "xp";

function tone(ctx: AudioContext, type: OscillatorType, f: number, at: number, len: number, peak: number, f1 = f) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  // (a brass-ish edge for the sawtooth ones: its top rolled off)
  if (type === "sawtooth" || type === "square") {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2400;
    o.connect(lp).connect(g);
  } else o.connect(g);
  g.connect(mixer.buses.effects);
  o.start(at);
  o.stop(at + len + 0.05);
}

function hiss(
  ctx: AudioContext,
  f: number,
  q: number,
  at: number,
  len: number,
  peak: number,
  type: BiquadFilterType = "bandpass",
) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = type;
  bp.frequency.value = f;
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + Math.min(0.01, len / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  s.connect(bp).connect(g).connect(mixer.buses.effects);
  s.start(at, Math.random());
  s.stop(at + len + 0.05);
}

/** One of the money's and the jobs' sounds, now (nothing when the sound isn't running yet). */
export function jobSound(kind: JobSound) {
  const ctx = ready();
  if (!ctx) return;
  const t = ctx.currentTime;
  switch (kind) {
    case "pay": {
      // a till's bell: a click, two bright partials
      hiss(ctx, 3200, 2, t, 0.05, 0.08);
      tone(ctx, "sine", 2093, t + 0.03, 0.9, 0.06);
      tone(ctx, "sine", 2637, t + 0.1, 0.8, 0.05);
      tone(ctx, "triangle", 4186, t + 0.03, 0.3, 0.015);
      break;
    }
    case "cash": {
      // notes riffled through the fingers: quick papery bursts
      for (let i = 0; i < 6; i++) hiss(ctx, 2600 + Math.random() * 1600, 1.4, t + i * 0.045, 0.05, 0.05);
      break;
    }
    case "xp": {
      tone(ctx, "sine", 1568, t, 0.18, 0.03);
      tone(ctx, "sine", 2093, t + 0.07, 0.22, 0.03);
      break;
    }
    case "promoted": {
      // a short brass rise: C E G — C held
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        const at = t + i * 0.11;
        const len = i === notes.length - 1 ? 1.1 : 0.22;
        tone(ctx, "sawtooth", f, at, len, 0.035);
        tone(ctx, "sawtooth", f * 1.004, at, len, 0.025);
        tone(ctx, "sine", f / 2, at, len, 0.03);
      });
      hiss(ctx, 6000, 0.7, t + 0.33, 0.6, 0.02, "highpass");
      break;
    }
    case "hired": {
      // a rubber stamp: a dull thump and the paper's slap
      tone(ctx, "sine", 140, t, 0.16, 0.18, 60);
      hiss(ctx, 900, 0.8, t, 0.07, 0.12);
      hiss(ctx, 2400, 1.2, t + 0.01, 0.04, 0.05);
      break;
    }
    case "monitor": {
      // the clinic's monitor: three beeps, a heartbeat apart
      for (let i = 0; i < 3; i++) tone(ctx, "sine", 980, t + 0.15 + i * 0.85, 0.16, 0.045);
      break;
    }
    case "atmKey": {
      tone(ctx, "square", 1400, t, 0.07, 0.025);
      break;
    }
    case "atmNotes": {
      // the dispenser: a motor's whirr, the notes counted out, the shutter
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(70, t);
      o.frequency.linearRampToValueAtTime(110, t + 0.3);
      o.frequency.setValueAtTime(110, t + 1.0);
      o.frequency.linearRampToValueAtTime(60, t + 1.2);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 500;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.1);
      g.gain.setValueAtTime(0.05, t + 1.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
      o.connect(lp).connect(g).connect(mixer.buses.effects);
      o.start(t);
      o.stop(t + 1.3);
      for (let i = 0; i < 10; i++) hiss(ctx, 3000, 1.5, t + 0.3 + i * 0.07, 0.035, 0.04);
      hiss(ctx, 700, 1, t + 1.25, 0.08, 0.08);
      break;
    }
  }
}
