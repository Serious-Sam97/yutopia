import { beatStart, HOTWIRE_MS, type WireBeat, wireBeat, wireNeeded } from "./crime-math";
import { hud } from "./store";

// (plan 147 F6a) The hotwire: at the wheel of a car I picked open (the contact's list — CrimeSelf.picked), not started
// yet (not in CrimeSelf.wired): no key, so no engine and no throttle till F's held under the dash HOTWIRE_MS; then the
// server's told (crime:wire) and it starts as any car does — (plan 153 phase 4) once the server says so (its `wired`),
// not before: a refusal leaves it dead. In three beats: the wires stripped, two coughs of the starter, it catches; let
// go, a spark and back to the start of the beat you were in. car/cars.ts asks each frame I drive; world/crime.ts lets
// the ring go once nobody's asked a moment.

/** cars I wired here, asked of the server (when): still dead till its word */
const asked = new Map<string, number>();
let wiring = "";
let held = 0;
let beat: WireBeat | "" = "";
/** when car/cars.ts last asked (performance.now) */
export const wireSeen = { at: 0 };
/** what the ring shows besides its share: the beat I'm in */
export const wireNow = { beat: "strip" as WireBeat };

let sounds: typeof import("./crime-sound") | null = null;
const loadSounds = () => {
  if (sounds) return;
  void import("./crime-sound").then((m) => {
    sounds = m;
  });
};

/** A frame at the wheel of `obj` (its object id): F held or not. True while it still needs wiring (no start, no
 *  throttle); `send` tells the server once it's done. */
export function hotwire(obj: string, f: boolean, dt: number, send: (id: string) => void): boolean {
  if (!wireNeeded(hud.get().crime, obj)) return false;
  wireSeen.at = performance.now();
  loadSounds();
  // (asked: dead till the server's word comes — given up after a while, to try again)
  const at = asked.get(obj);
  if (at !== undefined) {
    if (performance.now() - at < 2500) return true;
    asked.delete(obj);
    held = 0;
  }
  if (wiring !== obj) {
    wiring = obj;
    held = 0;
    beat = "";
  }
  const was = held;
  if (f) held += dt * 1000;
  else if (held > 0) {
    // (let go: a spark, back to the start of the beat)
    const back = beatStart(held / HOTWIRE_MS) * HOTWIRE_MS;
    if (back < held) {
      if (was > back + 40) sounds?.spark();
      held = back;
    }
  }
  const k = Math.min(1, held / HOTWIRE_MS);
  const b = wireBeat(k);
  if (f && b !== beat) {
    beat = b;
    sounds?.wireBeatSound(b);
  }
  if (!f) beat = "";
  wireNow.beat = b;
  if (held >= HOTWIRE_MS) {
    asked.set(obj, performance.now());
    held = 0;
    beat = "";
    hud.set({ crimeWire: 1 });
    send(obj);
    return true;
  }
  const r = Math.round(k * 50) / 50;
  if (hud.get().crimeWire !== r) hud.set({ crimeWire: r });
  return true;
}

/** The server's word on what's wired: mine asked of it forgotten once it's theirs (or the car's gone — chopped) */
export function wiredNow(wired: readonly string[], picked: readonly string[]) {
  for (const id of [...asked.keys()]) if (wired.includes(id) || !picked.includes(id)) asked.delete(id);
}
