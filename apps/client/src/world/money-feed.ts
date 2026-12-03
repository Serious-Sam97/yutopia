"use client";

import { isJob, JOBS, type JobId, type MoneyNote, whyName } from "@yutopia/shared/jobs";
import { useSyncExternalStore } from "react";
import { lang } from "@/lib/i18n";
import { jobSound } from "./jobs-sound";

// (docs/plan/150-jobs-core-quality.md, phase 3) What just moved, for the counter under the clock: each side of a
// money move its own line (an ATM's cash in and bank out both shown — they summed to nothing before), with a short
// reason, stacked newest first; and a job's XP as a chip (felling, sawing, a crime's XP — no § to show for it).
// Lines live FEED_MS; the counter reads them with useFeed. Pure enough to test (moneyLines).

export interface FeedLine {
  id: number;
  /** "cash" | "bank": a § line; "xp": a job's XP chip */
  side: "cash" | "bank" | "xp";
  n: number;
  /** a short reason (the statement's words; the job's name for XP) */
  why: string;
  at: number;
}

export const FEED_MS = 6000;
/** At most this many lines stacked (the oldest go). */
export const FEED_MAX = 5;

let seq = 0;
/** A money note's lines: one a side that moved (the bank's after the cash's). */
export function moneyLines(m: MoneyNote, pt: boolean, now: number): FeedLine[] {
  if (!m.d) return [];
  const why = m.why ? short(whyName(m.why, pt)) : "";
  const out: FeedLine[] = [];
  if (m.d.cash) out.push({ id: ++seq, side: "cash", n: m.d.cash, why, at: now });
  if (m.d.bank) out.push({ id: ++seq, side: "bank", n: m.d.bank, why, at: now });
  return out;
}
/** A job's XP as a chip line. */
export function xpLine(job: JobId, xp: number, pt: boolean, now: number): FeedLine | null {
  if (!isJob(job) || xp <= 0) return null;
  return { id: ++seq, side: "xp", n: xp, why: JOBS[job].name[pt ? 1 : 0], at: now };
}
/** "Pay · Transport" stays; anything long cut to fit beside the sum. */
const short = (s: string) => (s.length > 22 ? `${s.slice(0, 21)}…` : s);

/** The stack: new lines on top, at most FEED_MAX, none older than FEED_MS. */
export function stack(lines: readonly FeedLine[], add: readonly FeedLine[], now: number): FeedLine[] {
  return [...add.slice().reverse(), ...lines].filter((l) => now - l.at < FEED_MS).slice(0, FEED_MAX);
}

let lines: FeedLine[] = [];
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
const changed = () => {
  for (const f of subs) f();
};
function push(add: FeedLine[]) {
  if (!add.length) return;
  const now = Date.now();
  lines = stack(lines, add, now);
  changed();
  // (each line out after its time: swept when the oldest is due)
  if (timer) clearTimeout(timer);
  const sweep = () => {
    const t = Date.now();
    const next = lines.filter((l) => t - l.at < FEED_MS);
    if (next.length !== lines.length) {
      lines = next;
      changed();
    }
    timer = lines.length ? setTimeout(sweep, Math.max(50, FEED_MS - (t - lines[lines.length - 1].at))) : null;
  };
  timer = setTimeout(sweep, FEED_MS);
}

export const feed = {
  money(m: MoneyNote, pt: boolean) {
    push(moneyLines(m, pt, Date.now()));
  },
  xp(job: JobId, xp: number, pt: boolean) {
    const l = xpLine(job, xp, pt, Date.now());
    if (l) push([l]);
  },
};

export function useFeed(): FeedLine[] {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => lines,
    () => lines,
  );
}

/** (controller.ts's "money") a move told: its lines; a sound for money coming in (the ATM's own at the machine). */
export function moneyCame(m: MoneyNote) {
  if (!m.d) return;
  feed.money(m, lang() === "pt");
  const n = m.d.cash + m.d.bank;
  if (m.why === "found") jobSound("cash");
  else if (n > 0 && m.why !== "atm") jobSound("pay");
}
/** (controller.ts's "jobs:xp") a task's XP: its chip; a soft tick when it paid nothing (the pay's own chime else). */
export function xpCame(m: { job: JobId; xp: number; pay: number }) {
  feed.xp(m.job, m.xp, lang() === "pt");
  if (!m.pay && m.xp > 0) jobSound("xp");
}
