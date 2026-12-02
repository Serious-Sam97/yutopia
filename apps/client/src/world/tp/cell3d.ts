import { STATION } from "@yutopia/shared/grounds";
import { Mesh } from "three";
import { litMaterial } from "../look/lit";
import { G } from "./campus";

// (plan 146) The police station's holding cell (shared grounds.ts STATION.cell, on the station's ground storey): its
// bars every 0.15 m on its two open sides — east (x1) and north (z1) — a frame along their tops, a steel bunk on the
// back wall; as the non-space cell (grounds3d.ts "cell"). Decor only: the server keeps whoever's in it in. One merged
// mesh in the floor's own coords (x, up, z), its floor at 0 — the view lifts it to the storey's height.

const H = 2.4;
export function cellBars(): Mesh {
  const { x0, z0, x1, z1 } = STATION.cell;
  const g = new G();
  const bar = 0x3a3e42;
  for (let u = x0; u <= x1 + 1e-6; u += 0.15) g.color(bar).box(u - 0.02, 0, z1 - 0.02, u + 0.02, H, z1 + 0.02);
  for (let u = z0; u <= z1 + 1e-6; u += 0.15) g.color(bar).box(x1 - 0.02, 0, u - 0.02, x1 + 0.02, H, u + 0.02);
  // (the frame: along each side's top, and a rail low down)
  g.color(bar).box(x0, H - 0.06, z1 - 0.04, x1 + 0.04, H, z1 + 0.04);
  g.color(bar).box(x1 - 0.04, H - 0.06, z0, x1 + 0.04, H, z1 + 0.04);
  g.color(bar).box(x0, 0.1, z1 - 0.03, x1 + 0.03, 0.15, z1 + 0.03);
  g.color(bar).box(x1 - 0.03, 0.1, z0, x1 + 0.03, 0.15, z1 + 0.03);
  // the bunk: along the back (west) wall, on two legs
  g.color(0x8a8f94).box(x0 + 0.05, 0.42, z0 + 0.35, x0 + 0.8, 0.5, z1 - 0.45);
  for (const z of [z0 + 0.45, z1 - 0.6]) g.color(0x6a6f74).box(x0 + 0.55, 0, z, x0 + 0.62, 0.42, z + 0.07);
  const m = new Mesh(g.build(), litMaterial({ vertexColors: true }));
  m.name = "station-cell";
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
