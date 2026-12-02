import { homeOf } from "@yutopia/shared";
import { ATM_REACH, JOB_IDS, JOBS, type JobId } from "@yutopia/shared/jobs";

// (plan 144) What's at hand for the money and the jobs, where I stand: an ATM out on the land (the Grounds' street
// things — their chunk's, G), a job's place (its desk, on its floor). The server checks both again.

type Street = { STREET: readonly { kind: string; key: string; x: number; z: number }[] } | null;
type Here = { level: number; x: number; y: number };

/** The ATM I'm at (within ATM_REACH, out on the land), or null. */
export function atmNear(G: Street, me: Here): { key: string; x: number; z: number } | null {
  if (!G || me.level !== 0) return null;
  for (const t of G.STREET) if (t.kind === "atm" && Math.hypot(t.x - me.x, t.z - me.y) <= ATM_REACH) return t;
  return null;
}

/** The job whose place I'm at (a little inside its reach: the server's is 0.6 m more), or null. */
export function jobPlaceNear(map: { floor?: number; home?: number }, me: Here): JobId | null {
  for (const id of JOB_IDS) {
    const pl = JOBS[id].place;
    if (!pl) continue;
    const level = pl.level === "home" ? homeOf(map) : pl.level;
    if (me.level === level && Math.hypot(me.x - pl.x, me.y - pl.y) <= pl.r) return id;
  }
  return null;
}
