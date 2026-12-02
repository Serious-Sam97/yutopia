import { HOTWIRE_MS, wireNeeded } from "./crime-math";
import { hud } from "./store";

// (plan 147 F6a) The hotwire: at the wheel of a car I picked open (the contact's list — CrimeSelf.picked), not started
// yet (not in CrimeSelf.wired): no key, so no engine and no throttle till F's held under the dash HOTWIRE_MS; then the
// server's told (crime:wire) and it starts as any car does. car/cars.ts asks each frame I drive; world/crime.ts lets the
// ring go once nobody's asked a moment.

/** cars I wired here (the server's word may come a moment later) */
const done = new Set<string>();
let wiring = "";
let held = 0;
/** when car/cars.ts last asked (performance.now) */
export const wireSeen = { at: 0 };

/** A frame at the wheel of `obj` (its object id): F held or not. True while it still needs wiring (no start, no
 *  throttle); `send` tells the server once it's done. */
export function hotwire(obj: string, f: boolean, dt: number, send: (id: string) => void): boolean {
  if (!wireNeeded(hud.get().crime, obj) || done.has(obj)) return false;
  wireSeen.at = performance.now();
  if (wiring !== obj) {
    wiring = obj;
    held = 0;
  }
  // (let go: the wires drop, a little back)
  held = f ? held + dt * 1000 : Math.max(0, held - dt * 1500);
  if (held >= HOTWIRE_MS) {
    done.add(obj);
    held = 0;
    hud.set({ crimeWire: null });
    send(obj);
    return false;
  }
  const k = Math.round((held / HOTWIRE_MS) * 50) / 50;
  if (hud.get().crimeWire !== k) hud.set({ crimeWire: k });
  return true;
}

/** The server's word on what's wired: mine here forgotten once it's theirs (or the car's gone — chopped) */
export function wiredNow(wired: readonly string[], picked: readonly string[]) {
  for (const id of done) if (wired.includes(id) || !picked.includes(id)) done.delete(id);
}
