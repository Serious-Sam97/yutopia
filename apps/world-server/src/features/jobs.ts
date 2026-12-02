import {
  dutyWire,
  fmtMoney,
  hireWhy,
  isJob,
  JOB_IDS,
  JOBS,
  type JobId,
  type JobPlace,
  type JobState,
  jobLevel,
  payAt,
  RANK_BONUS,
  RANK_XP,
  rankOf,
} from "@yutopia/shared/jobs";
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

export interface JobsHooks {
  /** someone's jobs read (features/money.ts's fetch on joining brings both) */
  loaded(uid: number, jobs: JobState[]): void;
  /** someone's jobs (none: an empty list) */
  of(uid: number): JobState[];
  /** on duty in `job` right now */
  onDuty(p: Player, job: JobId): boolean;
  /** a task of `job` done: paid `base` (by rank, the Economy's scale) into the bank and `xp` counted; the pay */
  done(p: Player, job: JobId, base: number, xp: number, detail?: string, cash?: boolean): Promise<number>;
  /** (plan 146 F7a) a rank lost: back to the start of the one below */
  demote?(p: Player, job: JobId): void;
  /** (plan 146 F7a) fired: off the job, not hired again there till `until` (ms) */
  fire?(p: Player, job: JobId, until: number): void;
}

/** Where a job's place is on this world (its floor resolved). */
export function placeOf(room: WorldRoom, place: JobPlace): { level: number; x: number; y: number; r: number } {
  return { level: jobLevel(place, room.home), x: place.x, y: place.y, r: place.r };
}
const atPlace = (room: WorldRoom, p: Player, job: JobId): boolean => {
  const pl = JOBS[job].place;
  if (!pl) return false;
  const at = placeOf(room, pl);
  return p.level === at.level && Math.hypot(p.x - at.x, p.y - at.y) <= at.r + 0.6;
};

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
  const save = (uid: number) => {
    if (config.offline) return;
    void api
      .putJobs(uid, jobs.get(uid) ?? [])
      .catch((e: unknown) => console.warn(`[jobs] ${uid}'s jobs: ${String(e)}`));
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
  const say = (client: WorldClient, text: string, tone: "info" | "warn" = "info") =>
    room.send(client, "toast", { text, tone });

  const hooks: JobsHooks = {
    loaded(uid, list) {
      jobs.set(
        uid,
        list
          .filter((j) => isJob(j.job))
          .map((j) => ({ job: j.job, xp: j.xp | 0, hired: !!j.hired, onDuty: !!j.onDuty })),
      );
      send(uid);
    },
    of: (uid) => jobs.get(uid) ?? [],
    onDuty: (p, job) => !!jobs.get(p.uid)?.some((j) => j.job === job && j.hired && j.onDuty),
    async done(p, job, base, xp, detail, cash) {
      const j = jobs.get(p.uid)?.find((q) => q.job === job && q.hired);
      if (!j) return 0;
      const e = room.economy;
      const before = rankOf(j.xp);
      const pay = payAt(base, before, e.pay[job]);
      j.xp += Math.max(0, Math.round(xp));
      const after = rankOf(j.xp);
      save(p.uid);
      send(p.uid);
      // (plan 147: a crime's pay is cash in hand — plan 144 F2 — not the bank)
      if (pay > 0) await room.money?.change(p.uid, cash ? pay : 0, cash ? 0 : pay, `pay:${job}`, detail);
      if (after > before) {
        const bonus = Math.round(RANK_BONUS.slice(before, after).reduce<number>((a, b) => a + b, 0) * e.rankBonus);
        const c = clientOf(p);
        const title = JOBS[job].ranks[after - 1][0];
        if (c) room.send(c, "jobs:rank", { job, rank: after, bonus });
        if (c) say(c, `Promoted: ${title}${bonus ? ` — a bonus of ${fmtMoney(bonus)}` : ""}.`);
        if (bonus > 0) await room.money?.change(p.uid, 0, bonus, `rank:${job}`, title);
      }
      return pay;
    },
  };
  // (plan 146 F7a) fired from a job till then: "<uid>|<job>" → ms (the room's memory: a restart forgives)
  const firedTill = new Map<string, number>();
  hooks.demote = (p, job) => {
    const j = jobs.get(p.uid)?.find((q) => q.job === job);
    if (!j) return;
    const r = rankOf(j.xp);
    j.xp = r > 1 ? RANK_XP[r - 2] : 0;
    save(p.uid);
    send(p.uid);
  };
  hooks.fire = (p, job, until) => {
    firedTill.set(`${p.uid}|${job}`, until);
    const j = jobs.get(p.uid)?.find((q) => q.job === job);
    if (!j) return;
    j.hired = false;
    j.onDuty = false;
    save(p.uid);
    send(p.uid);
  };
  room.jobs = hooks;

  // hired, at the job's place: on duty at once
  room.on("jobs:hire", (client, m) => {
    const p = ready(client);
    const job = m?.job;
    if (!p || !isJob(job)) return;
    if (!JOBS[job].place) return say(client, `${JOBS[job].name[0]} isn't hiring yet.`, "warn");
    if (!atPlace(room, p, job)) return say(client, `Go to the ${JOBS[job].place?.name[0]} to be hired.`, "warn");
    if ((firedTill.get(`${p.uid}|${job}`) ?? 0) > Date.now())
      return say(client, `You were fired from ${JOBS[job].name[0]}: come back tomorrow.`, "warn");
    const why = hireWhy(held(p.uid), job);
    if (why === "held") return;
    if (why === "apart") return say(client, "Nobody's both police and a criminal: quit the other one first.", "warn");
    const j = entry(p.uid, job);
    j.hired = true;
    j.onDuty = true;
    save(p.uid);
    send(p.uid);
    say(client, `Hired: ${JOBS[job].name[0]} — ${JOBS[job].ranks[rankOf(j.xp) - 1][0]}. You're on duty.`);
  });
  // on duty only at the job's place; off duty anywhere
  room.on("jobs:duty", (client, m) => {
    const p = ready(client);
    const job = m?.job;
    const j = p && isJob(job) ? jobs.get(p.uid)?.find((q) => q.job === job && q.hired) : undefined;
    if (!p || !j || !isJob(job)) return;
    const on = !!m?.on;
    if (on === j.onDuty) return;
    if (on && !atPlace(room, p, job))
      return say(client, `Go on duty at the ${JOBS[job].place?.name[0] ?? "job's place"}.`, "warn");
    j.onDuty = on;
    save(p.uid);
    send(p.uid);
  });
  // quit from anywhere: its ranks kept (F4)
  room.on("jobs:quit", (client, m) => {
    const p = ready(client);
    const job = m?.job;
    const j = p && isJob(job) ? jobs.get(p.uid)?.find((q) => q.job === job && q.hired) : undefined;
    if (!p || !j || !isJob(job)) return;
    j.hired = false;
    j.onDuty = false;
    save(p.uid);
    send(p.uid);
    say(client, `You quit: ${JOBS[job].name[0]}. Your rank's kept if you come back.`);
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
      if (playersOf(p.uid).every((q) => q === p)) jobs.delete(p.uid);
    },
    dispose() {
      room.jobs = null;
    },
  };
});
