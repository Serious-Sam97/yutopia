// Plan 137 phase 15 — the switch (F12a): the world's people on the captured clips' runtime; `?anim=old` keeps plan
// 58's keyed moves until the switch is signed off (then they're deleted). Read once, from the page's address; off the
// page (node tests, workers) the old runtime, as the tests that pin it expect — and until the clip pack's in, the old
// moves stand in.

let on: boolean | null = null;
/** The new runtime asked for (the pack may still be loading: `mocapNow()`). */
export function anim137(): boolean {
  if (on === null) {
    try {
      // (or kept on this browser: localStorage `yutopia:anim` = "old" — the e2e config's YUTOPIA_ANIM=old)
      on =
        typeof location !== "undefined" &&
        new URLSearchParams(location.search).get("anim") !== "old" &&
        globalThis.localStorage?.getItem("yutopia:anim") !== "old";
    } catch {
      on = false;
    }
  }
  return on;
}
/** (tests, benches) Set it. */
export function setAnim137(v: boolean): void {
  on = v;
}

/** (plan 137 F4c, decided again for the world 2026-11-30: today's speeds — the captured walk 1.3 / run 3.6 left the
 *  vault off the run behind, gated on plan 56's speeds) — the captured only where this browser asks for them
 *  (localStorage `yutopia:speeds` = "captured") */
export function speeds137(): boolean {
  try {
    return anim137() && globalThis.localStorage?.getItem("yutopia:speeds") === "captured";
  } catch {
    return false;
  }
}

/** (plan 137 F3c, decided again for the world 2026-11-30: the capsule leads — full root motion moved her off the spots
 *  sitting, hopping onto things and Flowmotion's runs depend on, and slowed every start. Then, the user's of the same
 *  day: let go of the stick, she carries on through her stop as it plays — the stops move my body, the rest the
 *  capsule's; not a pivot nor a turn on the spot: led by them, the stick did nothing for a second.) This browser can ask
 *  otherwise: localStorage `yutopia:root` = "on" (wherever the graph leads) or "off" (nowhere). */
export function root137(state = ""): boolean {
  let how: string | null = null;
  try {
    how = globalThis.localStorage?.getItem("yutopia:root") ?? null;
  } catch {}
  if (!anim137() || how === "off") return false;
  if (how === "on") return true;
  // (the pivot and the turn on the spot the capsule's: led by their clips, the stick did nothing till they ended — the
  // user's, 2026-11-30)
  return state === "stop";
}
