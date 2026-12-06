import { DEPOTS } from "@yutopia/shared/grounds";
import {
  bonusFor,
  dutyWire,
  hireWhy,
  isJob,
  JOB_IDS,
  JOBS,
  type JobId,
  type JobPlace,
  type JobState,
  jobLevel,
  jobPlacesOf,
  payAt,
  RANK_XP,
  rankOf,
} from "@yutopia/shared/jobs";
import { bi } from "@yutopia/shared/say";
import { api } from "../api.ts";
import { config } from "../config.ts";
import type { Player } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// Everyone's jobs (docs/plan/144-the-jobs.md): any number held at once and on duty in all of them together (F4b,
// F4.1b) — never police and criminal both (F4.2a). Hired at the job's own place and put on duty there (F5a); off duty
// or quit from anywhere (the phone's Jobs app). Kept by the API (job ranks); what everyone sees — the jobs someone's on
// duty in — is Player.jobs. Each job's work is its own plan's: when a task's done it calls `done` here, which pays by
// rank and the Economy's settings, and counts the XP (a rank reached pays its bonus).
// (plan 150) One rule: a task pays (and counts) only on duty. Leaving for good puts you off duty (F1a). XP's saves are
// batched (SAVE_MS; flushed on leaving and on a hire, a quit, a rank); the pay curve is shared jobs.ts RANK_PAY (F3a).

/** (plan 150) XP from busy work (a builder's pieces) saved at most this often. */
const SAVE_MS = 2000;

export interface JobsHooks {
  /** someone's jobs read (features/money.ts's fetch on joining brings both) */
  loaded(uid: number, jobs: JobState[]): void;
  /** someone's jobs (none: an empty list) */
  of(uid: number): JobState[];
  /** on duty in `job` right now */
  onDuty(p: Player, job: JobId): boolean;
  /** a task of `job` done, on duty: paid `base` (by rank, the Economy's scale) into the bank and `xp` counted; the
   *  pay (0 off duty, or if the change failed) */
  done(p: Player, job: JobId, base: number, xp: number, detail?: string, cash?: boolean): Promise<number>;
  /** (plan 146 F7a) a rank lost: back to the start of the one below */
  demote?(p: Player, job: JobId): void;
  /** (plan 146 F7a) fired: off the job, not hired again there till `until` (ms) */
  fire?(p: Player, job: JobId, until: number): void;
  /** (plan 150 phase 6) hired by someone at the place (the desk's NPC): as `jobs:hire` */
  hire?(client: WorldClient, job: JobId): void;
  /** (plan 150 phase 6) told when someone's hired (features/job-folk.ts: the place's person says so) */
  hired?(p: Player, job: JobId): void;
  /** (plan 150, the checks) how many saves were sent — batched: many tasks, one save */
  flushes: number;
}

/** Where a job's place is on this world (its floor resolved). */
export function placeOf(room: WorldRoom, place: JobPlace): { level: number; x: number; y: number; r: number } {
  return { level: jobLevel(place, room.home), x: place.x, y: place.y, r: place.r };
}
// (plan 156 F2a: Transport's at any depot's window — God mode's kits)
const atPlace = (room: WorldRoom, p: Player, job: JobId): boolean =>
  jobPlacesOf(job, DEPOTS).some((pl) => {
    const at = placeOf(room, pl);
    return p.level === at.level && Math.hypot(p.x - at.x, p.y - at.y) <= at.r + 0.6;
  });

registerFeature((room: WorldRoom) => {
  const jobs = new Map<number, JobState[]>();

  const playersOf = (uid: number) => [...room.state.players.values()].filter((q) => q.uid === uid && !q.bot);
  const clientOf = (p: Player) => room.clients.getById(p.sid) as WorldClient | undefined;
  const send = (uid: number) => {
    const list = jobs.get(uid) ?? [];
    const wire = dutyWire(list);
    for (const p of playersOf(uid)) {
      p.jobs = wire;
      const c = clientOf(p);
      if (c) room.send(c, "jobs", { jobs: list });
    }
  };
  // (one save at a time a person, in order: a later one never lands before an earlier — each a copy of then)
  const saving = new Map<number, Promise<void>>();
  const flush = (uid: number) => {
    const t = timers.get(uid);
    if (t) clearTimeout(t);
    timers.delete(uid);
    hooks.flushes++;
    if (config.offline) return;
    const list = (jobs.get(uid) ?? []).map((j) => ({ ...j }));
    const next = (saving.get(uid) ?? Promise.resolve())
      .then(() => api.putJobs(uid, list))
      .then(
        () => undefined,
        (e: unknown) => console.warn(`[jobs] ${uid}'s jobs: ${String(e)}`),
      );
    saving.set(uid, next);
    void next.finally(() => {
      if (saving.get(uid) === next) {
        saving.delete(uid);
        // (gone meanwhile: their copy goes now it's saved)
        if (!playersOf(uid).length && !timers.has(uid)) jobs.delete(uid);
      }
    });
    return next;
  };
  // (plan 150) a save soon — XP from busy work batched; `now` for what mustn't wait (a hire, a quit, a rank)
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const save = (uid: number, now = false) => {
    if (now) return void flush(uid);
    if (timers.has(uid)) return;
    timers.set(
      uid,
      setTimeout(() => {
        timers.delete(uid);
        send(uid);
        flush(uid);
      }, SAVE_MS),
    );
  };
  const entry = (uid: number, job: JobId): JobState => {
    const list = jobs.get(uid) ?? [];
    jobs.set(uid, list);
    let j = list.find((q) => q.job === job);
    if (!j) {
      j = { job, xp: 0, hired: false, onDuty: false };
      list.push(j);
      list.sort((a, b) => JOB_IDS.indexOf(a.job) - JOB_IDS.indexOf(b.job));
    }
    return j;
  };
  const held = (uid: number): JobId[] => (jobs.get(uid) ?? []).filter((j) => j.hired).map((j) => j.job);
  const ready = (client: WorldClient): Player | null => {
    const p = room.state.players.get(client.sessionId);
    return p && !p.bot && jobs.has(p.uid) ? p : null;
  };
  const say = (client: WorldClient, en: string, pt: string, tone: "info" | "warn" = "info") =>
    room.send(client, "toast", { ...bi(en, pt), tone });
  const nm = (job: JobId) => JOBS[job].name;
  const placeName = (job: JobId) => JOBS[job].place?.name ?? (["job's place", "local do trabalho"] as const);

  const hooks: JobsHooks = {
    loaded(uid, list) {
      // (a copy still here — another tab, or a save on its way: it's newer than what was read)
      if (jobs.has(uid)) return send(uid);
      jobs.set(
        uid,
        // (F1a: everyone arrives off duty — a crash left some on)
        list
          .filter((j) => isJob(j.job))
          // (plan 168 phase 0: but a Transport run still in hand is still their shift)
          .map((j) => ({
            job: j.job,
            xp: j.xp | 0,
            hired: !!j.hired,
            // (plan 170 F9a: the hired criminal is always on duty — there's no clocking in to a crime)
            onDuty: !!j.hired && (j.job === "criminal" || (j.job === "transport" && !!room.transport?.has(uid))),
          })),
      );
      send(uid);
    },
    of: (uid) => jobs.get(uid) ?? [],
    flushes: 0,
    onDuty: (p, job) => !!jobs.get(p.uid)?.some((j) => j.job === job && j.hired && j.onDuty),
    async done(p, job, base, xp, detail, cash) {
      // (one rule: on duty — a task off duty isn't the job's)
      const j = jobs.get(p.uid)?.find((q) => q.job === job && q.hired && q.onDuty);
      if (!j) return 0;
      const e = room.economy;
      const before = rankOf(j.xp);
      const pay = payAt(base, before, e.pay[job]);
      const gained = Math.max(0, Math.round(xp));
      j.xp += gained;
      const after = rankOf(j.xp);
      if (after > before) {
        save(p.uid, true);
        send(p.uid);
      } else if (gained) save(p.uid);
      // (plan 147: a crime's pay is cash in hand — plan 144 F2 — not the bank)
      // (what was really paid: none if the change failed — the caller says what it says from this)
      let paid = pay;
      if (pay > 0) {
        const w = await room.money?.change(p.uid, cash ? pay : 0, cash ? 0 : pay, `pay:${job}`, detail);
        if (!w) {
          paid = 0;
          console.warn(`[jobs] ${p.uid}'s ${job} pay of ${pay} didn't go through (${detail ?? ""})`);
        }
      }
      const c = clientOf(p);
      if (c && (gained || paid)) room.send(c, "jobs:xp", { job, xp: gained, pay: paid });
      if (after > before) {
        // (every rank passed counts; the banner says what was really paid — the bonus's change checked)
        const bonus = bonusFor(before, after, e.rankBonus);
        const title = JOBS[job].ranks[after - 1][0];
        const got = bonus > 0 && (await room.money?.change(p.uid, 0, bonus, `rank:${job}`, title)) ? bonus : 0;
        if (bonus > 0 && !got) console.warn(`[jobs] ${p.uid}'s ${job} rank bonus of ${bonus} didn't go through`);
        const cc = clientOf(p);
        if (cc) room.send(cc, "jobs:rank", { job, rank: after, bonus: got });
      }
      return paid;
    },
  };
  // (plan 146 F7a) fired from a job till then: "<uid>|<job>" → ms (the room's memory: a restart forgives)
  const firedTill = new Map<string, number>();
  hooks.demote = (p, job) => {
    const j = jobs.get(p.uid)?.find((q) => q.job === job);
    if (!j) return;
    const r = rankOf(j.xp);
    j.xp = r > 1 ? RANK_XP[r - 2] : 0;
    save(p.uid, true);
    send(p.uid);
  };
  hooks.fire = (p, job, until) => {
    firedTill.set(`${p.uid}|${job}`, until);
    const j = jobs.get(p.uid)?.find((q) => q.job === job);
    if (!j) return;
    j.hired = false;
    j.onDuty = false;
    save(p.uid, true);
    send(p.uid);
  };

  // hired, at the job's place: on duty at once
  const hire = (client: WorldClient, job: JobId) => {
    const p = ready(client);
    if (!p) return;
    if (!JOBS[job].place)
      return say(client, `${nm(job)[0]} isn't hiring yet.`, `${nm(job)[1]} ainda não contrata.`, "warn");
    const [en, pt] = placeName(job);
    if (!atPlace(room, p, job))
      return say(client, `Go to the ${en} to be hired.`, `Contrata-se no local: ${pt}.`, "warn");
    if ((firedTill.get(`${p.uid}|${job}`) ?? 0) > Date.now())
      return say(
        client,
        `You were fired from ${nm(job)[0]}: come back tomorrow.`,
        `Você foi demitido de ${nm(job)[1]}: volte amanhã.`,
        "warn",
      );
    const why = hireWhy(held(p.uid), job);
    if (why === "held") return;
    if (why === "apart")
      return say(
        client,
        "Nobody's both police and a criminal: quit the other one first.",
        "Ninguém é policial e criminoso ao mesmo tempo: peça demissão do outro antes.",
        "warn",
      );
    const j = entry(p.uid, job);
    j.hired = true;
    j.onDuty = true;
    save(p.uid, true);
    send(p.uid);
    const r = JOBS[job].ranks[rankOf(j.xp) - 1];
    say(client, `Hired: ${nm(job)[0]} — ${r[0]}. You're on duty.`, `Contratado: ${nm(job)[1]} — ${r[1]}. Em serviço.`);
    room.send(client, "jobs:hired", { job });
    hooks.hired?.(p, job);
  };
  hooks.hire = hire;
  room.jobs = hooks;
  room.on("jobs:hire", (client, m) => {
    if (isJob(m?.job)) hire(client, m.job);
  });
  // on duty only at the job's place; off duty anywhere
  room.on("jobs:duty", (client, m) => {
    const p = ready(client);
    const job = m?.job;
    const j = p && isJob(job) ? jobs.get(p.uid)?.find((q) => q.job === job && q.hired) : undefined;
    if (!p || !j || !isJob(job)) return;
    const on = !!m?.on;
    if (on === j.onDuty) return;
    // (plan 170 F9a: Nico's people are on till they quit)
    if (!on && job === "criminal")
      return say(
        client,
        "Nico's people don't clock off — quit, or stay in.",
        "Gente do Nico não bate ponto — saia de vez, ou fique.",
        "warn",
      );
    if (on && !atPlace(room, p, job)) {
      const [en, pt] = placeName(job);
      return say(client, `Go on duty at the ${en}.`, `Entre em serviço no local: ${pt}.`, "warn");
    }
    // (plan 168 phase 0: a load in hand is delivered or given back first — off duty it would pay nothing)
    if (!on && job === "transport" && room.transport?.has(p.uid))
      return say(
        client,
        "Deliver your load, or give it back, before going off duty.",
        "Entregue sua carga, ou devolva, antes de sair de serviço.",
        "warn",
      );
    j.onDuty = on;
    save(p.uid, true);
    send(p.uid);
  });
  // quit from anywhere: its ranks kept (F4) — the phone asks first (plan 150)
  room.on("jobs:quit", (client, m) => {
    const p = ready(client);
    const job = m?.job;
    const j = p && isJob(job) ? jobs.get(p.uid)?.find((q) => q.job === job && q.hired) : undefined;
    if (!p || !j || !isJob(job)) return;
    j.hired = false;
    j.onDuty = false;
    save(p.uid, true);
    send(p.uid);
    say(
      client,
      `You quit: ${nm(job)[0]}. Your rank's kept if you come back.`,
      `Você pediu demissão: ${nm(job)[1]}. Seu cargo fica guardado se voltar.`,
    );
  });
  room.on("jobs:get", (client) => {
    const p = ready(client);
    if (p) room.send(client, "jobs", { jobs: jobs.get(p.uid) ?? [] });
  });

  return {
    join(client, p) {
      // (another tab of theirs in: what they hold, here too)
      const list = jobs.get(p.uid);
      if (!list) return;
      p.jobs = dutyWire(list);
      room.send(client, "jobs", { jobs: list });
    },
    leave(_client, p) {
      if (!playersOf(p.uid).every((q) => q === p)) return;
      // (F1a: gone for good — the last tab, past the reconnect wait: off duty, saved now)
      const list = jobs.get(p.uid);
      if (list?.some((j) => j.onDuty)) for (const j of list) j.onDuty = false;
      if (list) flush(p.uid);
      if (!saving.has(p.uid)) jobs.delete(p.uid);
    },
    dispose() {
      // (a restart: what's batched saved now — the room waits)
      for (const uid of [...timers.keys()]) {
        const next = flush(uid);
        if (next) room.closing.push(next);
      }
      room.jobs = null;
    },
  };
});
