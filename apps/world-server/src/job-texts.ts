import { JOB_PEOPLE, type JobPerson } from "@yutopia/shared/phone";
import { api } from "./api.ts";
import { config } from "./config.ts";

// (docs/plan/173-the-phone.md phase 5) the jobs' people text you: Nico's offers and warnings, Dispatch's word, the
// desk sergeant's calls, the foreman's contract, the client. The API keeps each as their own thread (as Vortex's), so
// it's in Messages after a reload and arrives as a notice (the API pushes it back through us: phone:live). The toast
// on the feed stays as it was — this is the record. Offline (tests, the offline world) nothing is sent.

const lastAt = new Map<string, number>();
const GAP_MS = 2500; // one text a person a player, at most this often (a burst of calls is the board's, not texts)

export function jobText(uid: number, who: JobPerson, en: string, pt: string, opts: { name?: string } = {}) {
  if (config.offline || !uid || !en) return;
  const key = `${uid}:${who}`;
  const now = Date.now();
  if (now - (lastAt.get(key) ?? 0) < GAP_MS) return;
  lastAt.set(key, now);
  if (lastAt.size > 2000) for (const [k, at] of lastAt) if (now - at > 60_000) lastAt.delete(k);
  const person = JOB_PEOPLE[who];
  void api
    .npcText({
      user_id: uid,
      who,
      name: (opts.name ?? person.name[0]).slice(0, 40),
      body: en.slice(0, 1000),
      pt: pt.slice(0, 1000),
      app: person.job,
    })
    .catch((e) => console.warn("[phone] job text", (e as Error).message));
}
