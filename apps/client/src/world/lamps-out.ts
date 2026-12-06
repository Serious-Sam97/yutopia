// (plan 172, what was left) Street lamps truly out: where a case's dead-lamp evidence lies, and round the Lantern
// Moth once it's taken the light. Read by the lamps' real lights (tp/parts/sun.ts) and their glow cards
// (tp/grounds3d.ts); set by world/detective.ts. The posts' own heads stay as they're merged — the light's what goes.
export interface DarkArea {
  x: number;
  z: number;
  r: number;
}
let areas: DarkArea[] = [];
let sig = "";
/** The areas where no street lamp is lit (the whole set, each time) */
export function setLampsOut(next: DarkArea[]): void {
  const s = next.map((a) => `${Math.round(a.x)},${Math.round(a.z)},${a.r}`).join("|");
  if (s === sig) return;
  sig = s;
  areas = next;
  rev++;
}
let rev = 0;
/** Counts each change of the set (a drawer redoes its lamps when it's moved on) */
export const lampsOutRev = () => rev;
export function lampOut(x: number, z: number): boolean {
  for (const a of areas) if (Math.hypot(x - a.x, z - a.z) < a.r) return true;
  return false;
}
