import { Group, Mesh } from "three";
import { CELL_GATE } from "../law-math";
import { litMaterial } from "../look/lit";
import { G } from "./campus";

// (plan 146; plan 152 phase 4) The police station's holding cell (shared grounds.ts STATION.cell, on the station's
// ground storey). Its bars, bunk and toilet are the station's furniture now (shared fam/police.ts: solid in the
// physics, laid by the layout — the gate's gap in the east run); here only its gate, swung open a moment as someone's
// put in or let out (law-math CELL_GATE.openAt, set by world/law.ts as it hears it) and shut again with the clang. One group in
// the floor's own coords (x, up, z), its floor at 0 — the view lifts it to the storey's height, turns it.

const H = 2.3;
/** The gate's gap (law-math's CELL_GATE: where, when it was last opened) — open 1.6 s, swung over 0.5 s each way */
const GATE = CELL_GATE;
const OPEN_MS = 1600;
const SWING_MS = 500;
const WIDE = 1.45; // rad, out into the room

export function cellGateModel(): Group {
  const w = GATE.z1 - GATE.z0;
  const g = new G();
  const bar = 0x3a3e42;
  // (its leaf from the hinge, along −z: the bars, the frame round them, the lock's box at its free end)
  for (let u = 0.06; u <= w - 0.05; u += 0.15) g.color(bar).box(-0.016, 0.06, -u - 0.016, 0.016, H - 0.05, -u + 0.016);
  g.color(0x2a2d30).box(-0.025, H - 0.06, -w, 0.025, H, 0);
  g.color(0x2a2d30).box(-0.025, 0.04, -w, 0.025, 0.1, 0);
  g.color(0x2a2d30).box(-0.025, 1.15, -w, 0.025, 1.2, 0);
  g.color(0x2a2d30).box(-0.025, 0.04, -0.04, 0.025, H, 0);
  g.color(0x2a2d30).box(-0.025, 0.04, -w, 0.025, H, -w + 0.04);
  g.color(0xa7abae).box(-0.05, 0.98, -w + 0.02, 0.05, 1.14, -w + 0.12);
  const leaf = new Mesh(g.build(), litMaterial({ vertexColors: true }));
  leaf.name = "cell-gate-leaf";
  leaf.castShadow = true;
  leaf.receiveShadow = true;
  const pivot = new Group();
  pivot.name = "station-cell-gate";
  pivot.position.set(GATE.x, 0, GATE.z1);
  pivot.add(leaf);
  return pivot;
}

/** How far open (0 shut … 1 wide) at `now`, from the last opening */
export function gateOpen(now: number): number {
  const t = now - GATE.openAt;
  if (!GATE.openAt || t < 0 || t > OPEN_MS + SWING_MS) return 0;
  const k = t < SWING_MS ? t / SWING_MS : t < OPEN_MS ? 1 : 1 - (t - OPEN_MS) / SWING_MS;
  return k * k * (3 - 2 * k);
}

/** The gate turned as open as it is: round its hinge, out into the room (+x) */
export function swingGate(gate: Group, now: number): void {
  gate.rotation.y = -gateOpen(now) * WIDE;
}
