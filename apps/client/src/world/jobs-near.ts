import { homeOf } from "@yutopia/shared";
import { cashReach, JOB_IDS, type JobId, jobLevel, jobPlacesOf } from "@yutopia/shared/jobs";

// (plan 144) What's at hand for the money and the jobs, where I stand: an ATM out on the land (the Grounds' street
// things — their chunk's, G), a job's place (its desk, on its floor). The server checks both again.

type Street = { STREET: readonly { kind: string; key: string; x: number; z: number }[] } | null;
type Here = { level: number; x: number; y: number };

/** The ATM I'm at (within ATM_REACH, out on the land), or null. */
export function atmNear(G: Street, me: Here): { key: string; kind: string; x: number; z: number } | null {
  if (!G || me.level !== 0) return null;
  // (plan 150 F4a: the teller's window too)
  for (const t of G.STREET) if (Math.hypot(t.x - me.x, t.z - me.y) <= cashReach(t.kind)) return t;
  return null;
}

type Depots = readonly { window: { x: number; z: number } }[];
/** (plan 156) The depots as laid (the Grounds' DEPOTS, God mode's kits — the live list, kept by whoever has the
 *  Grounds: tp/transport3d.ts), for Transport's places. */
let depotsNow: Depots | null = null;
export const noteDepots = (d: Depots | null) => {
  depotsNow = d;
};

/** The job whose place I'm at (a little inside its reach: the server's is 0.6 m more), or null. (plan 156 F2a:
 *  Transport's at any depot's window.) */
export function jobPlaceNear(
  map: { floor?: number; home?: number } | null,
  me: Here,
  depots = depotsNow,
): JobId | null {
  // (plan 173: none on the phone's dev page, nor before the map arrives)
  if (!map) return null;
  for (const id of JOB_IDS)
    for (const pl of jobPlacesOf(id, depots)) {
      const level = jobLevel(pl, homeOf(map));
      if (me.level === level && Math.hypot(me.x - pl.x, me.y - pl.y) <= pl.r) return id;
    }
  return null;
}

/** (plan 173, e2e) Where a job hires — its first place (Transport: the first depot as laid), on its floor — or null. */
export function jobPlaceOf(map: { floor?: number; home?: number } | null, job: JobId, depots = depotsNow): Here | null {
  if (!map) return null;
  const pl = jobPlacesOf(job, depots)[0];
  return pl ? { x: pl.x, y: pl.y, level: jobLevel(pl, homeOf(map)) } : null;
}
