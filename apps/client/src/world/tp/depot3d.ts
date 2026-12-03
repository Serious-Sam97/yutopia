import {
  DEPOT_ANNEX,
  DEPOT_BAYS_LOCAL,
  DEPOT_BIG_DOOR,
  DEPOT_DOCKS,
  DEPOT_FENCE,
  DEPOT_FENCE_H,
  DEPOT_GATE,
  DEPOT_GATEWAY,
  DEPOT_PROPS,
  DEPOT_SIDE_DOOR,
  DEPOT_SPAN,
  DEPOT_YARD,
} from "@yutopia/shared/depots";
import type * as GroundsModule from "@yutopia/shared/grounds";
import { type BoardLoad, stopName, type TransportView } from "@yutopia/shared/transport";
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  type WebGLRenderer,
} from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { asset } from "@/lib/asset";
import { adoptLife } from "../look/lit";
import { tinted } from "./campus";
import type { ThirdPersonView } from "./view";

// (docs/plan/157-depot-looks.md) A depot as it's seen, in its kit's frame (shared depots.ts: +x along the shed's front,
// +z out of its door), turned its way — so a depot God mode puts down has all of it:
// - F1a: the life look's models (tools/art/depot/depot.py → /life/depot.glb): the dispatcher's annex, the loads
//   board's frame, the dock doors and the big door's frame, the yard's things (DEPOT_PROPS), the pylon, the gate's leaf
//   — every placed copy merged by what it's made of (metal, paint, gloss, glass, the lamps): a handful of draws a depot;
// - F2a: its paving — the plot round the shed and its way in to the street (shared grounds.ts depotMouth) — one
//   picture over the land: worn asphalt, patches, cracks, oil, the bays' lines and numbers, the docks' hatched aprons,
//   the walkway to the hatch, the arrows and the limit at the gateway; the snow ploughed into piles at its edges;
// - F6a: the chain-link fence and its gate, the pylon's faces (its name, what it does), the lit "DESPACHO" box, the
//   drivers-wanted poster, the docks' numbers, the limit sign, the "drivers to dispatch" plate — PT/EN;
// - F5a: the loads board, lit amber on black: the loads waiting (mine to see on duty), sized to fit;
// - F8a: at night its lamps lit (the floods, the docks', the canopy's, the signs) and pools of their light painted on
//   the asphalt (additive; no real light — an idle light costs every lit draw: plan 89).
// The fallback till the models load: transport3d's old procedural dressing.

type G = typeof GroundsModule;
type Kit = GroundsModule.DepotKit;
type Bucket = "metal" | "matte" | "gloss" | "glass" | "glow" | "red" | "green" | "chain";
const BUCKETS: Bucket[] = ["metal", "matte", "gloss", "glass", "glow", "red", "green", "chain"];
const METAL = new Set(["galv", "galvDark", "steel", "curtain", "alu"]);
const GLOSS = new Set(["wrap", "reflect", "screen", "yellow", "navy"]);
const bucketOf = (name: string): Bucket =>
  name === "glass"
    ? "glass"
    : name === "glow"
      ? "glow"
      : name === "glowRed"
        ? "red"
        : name === "glowGreen"
          ? "green"
          : name === "chainlink"
            ? "chain"
            : METAL.has(name)
              ? "metal"
              : GLOSS.has(name)
                ? "gloss"
                : "matte";

/** The kit's models: each root's geometry by bucket, in its own frame (three's: x across, y up, +z its front). */
type Models = Map<string, Map<Bucket, BufferGeometry>>;
let models: Models | "loading" | "failed" | null = null;
let modelsRev = 0;
/** The life look's depot models (loaded the first time a depot's near); null till then. */
export function depotModels(renderer: WebGLRenderer): Models | null {
  if (models === null) {
    models = "loading";
    void import("../look/life-assets")
      .then((A) => A.loadLifeGLTF(renderer, asset("/life/depot.glb")))
      .then((gltf) => {
        const out: Models = new Map();
        gltf.scene.updateMatrixWorld(true);
        for (const root of gltf.scene.children) {
          const inv = new Matrix4().copy(root.matrixWorld).invert();
          const by = new Map<Bucket, BufferGeometry[]>();
          root.traverse((o) => {
            const m = o as Mesh;
            if (!m.isMesh) return;
            const mat = m.material as MeshStandardMaterial;
            const b = bucketOf(mat?.name ?? "");
            const g = m.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inv, m.matrixWorld));
            for (const a of Object.keys(g.attributes))
              if (a !== "position" && a !== "normal" && a !== "uv") g.deleteAttribute(a);
            if (b !== "chain") g.deleteAttribute("uv");
            const c = mat?.color ?? new Color(0.5, 0.5, 0.5);
            const t = tinted(g, c.getHex());
            const l = by.get(b) ?? [];
            l.push(t);
            by.set(b, l);
          });
          const one = new Map<Bucket, BufferGeometry>();
          for (const [b, l] of by) {
            const g = mergeGeometries(l, false);
            for (const p of l) p.dispose();
            if (g) one.set(b, g);
          }
          out.set(root.name, one);
        }
        // (the loader's own: let go)
        gltf.scene.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          m.geometry.dispose();
          (m.material as MeshStandardMaterial).dispose();
        });
        models = out;
        modelsRev++;
      })
      .catch(() => {
        models = "failed";
      });
    return null;
  }
  return typeof models === "string" ? null : models;
}
export const depotModelsRev = (): number => modelsRev;
export const depotModelsFailed = (): boolean => models === "failed";

// ── the pictures (canvases), made once each (by what's on them) and kept ──
const pictures = new Map<string, CanvasTexture>();
function picture(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture | null {
  const had = pictures.get(key);
  if (had) return had;
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d");
  if (!g) return null;
  draw(g);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  pictures.set(key, t);
  return t;
}
const SANS = `"Helvetica Neue", "Arial Narrow", Arial, sans-serif`;
/** A line of text drawn no wider than `max` (squeezed across if it must be: never cut off). */
function fitText(g: CanvasRenderingContext2D, s: string, x: number, y: number, max: number) {
  const w = g.measureText(s).width;
  if (w <= max) {
    g.fillText(s, x, y);
    return;
  }
  const k = max / w;
  g.save();
  g.translate(x, y);
  g.scale(k, 1);
  g.fillText(s, 0, 0);
  g.restore();
}
/** A seeded random (the same scuffs on every depot's paving each time). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
/** The depot's mark: a navy box with an arrow round it (the pylon's, the poster's, the fleet's). */
export function drawMark(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  ink = "#f4f1e6",
  on = "#1f2f4f",
) {
  g.save();
  g.translate(x, y);
  g.fillStyle = on;
  g.beginPath();
  g.arc(0, 0, s, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.lineWidth = s * 0.12;
  // (a parcel, in three-quarter view)
  const b = s * 0.42;
  g.beginPath();
  g.moveTo(-b, -b * 0.3);
  g.lineTo(0, -b * 0.75);
  g.lineTo(b, -b * 0.3);
  g.lineTo(b, b * 0.55);
  g.lineTo(0, b);
  g.lineTo(-b, b * 0.55);
  g.closePath();
  g.moveTo(-b, -b * 0.3);
  g.lineTo(0, b * 0.15);
  g.lineTo(b, -b * 0.3);
  g.moveTo(0, b * 0.15);
  g.lineTo(0, b);
  g.stroke();
  // (the arrow sweeping round it)
  g.lineWidth = s * 0.1;
  g.beginPath();
  g.arc(0, 0, s * 0.76, Math.PI * 0.95, Math.PI * 1.85);
  g.stroke();
  const a = Math.PI * 1.85;
  const ax = Math.cos(a) * s * 0.76;
  const ay = Math.sin(a) * s * 0.76;
  g.beginPath();
  g.moveTo(ax + s * 0.2, ay + s * 0.02);
  g.lineTo(ax - s * 0.06, ay - s * 0.14);
  g.lineTo(ax - s * 0.02, ay + s * 0.2);
  g.closePath();
  g.fill();
  g.restore();
}

/** (plan 157 F9a) The fleet's wrap: one picture a side of a vehicle's box (`aspect`: its length over its height) — a navy
 *  swoosh rising to the back under a yellow line, the mark and the depot's name by the nose. `flip`: the side whose
 *  nose is on the picture's right (the swoosh and the words mirrored round, the letters not). */
export function liveryTex(kind: string, pt: boolean, aspect: number, flip: boolean): CanvasTexture | null {
  const w = 1024;
  const h = Math.max(128, Math.min(640, Math.round(w / Math.max(0.5, aspect))));
  return picture(`livery|${kind}|${pt}|${h}|${flip}`, w, h, (g) => {
    g.clearRect(0, 0, w, h);
    const X = (x: number) => (flip ? w - x : x);
    const curve = (lift: number) => {
      g.moveTo(X(0), h * (0.82 - lift));
      g.bezierCurveTo(X(w * 0.45), h * (0.86 - lift), X(w * 0.7), h * (0.62 - lift), X(w), h * (0.36 - lift));
    };
    g.fillStyle = "#1f2f4f";
    g.beginPath();
    g.moveTo(X(0), h);
    curve(0);
    g.lineTo(X(w), h);
    g.closePath();
    g.fill();
    g.strokeStyle = "#e8be32";
    g.lineWidth = Math.max(4, h * 0.035);
    g.beginPath();
    curve(0.07);
    g.stroke();
    const r = h * 0.2;
    const mx = X(w * 0.03 + r * 1.2);
    drawMark(g, mx, h * 0.36, r);
    g.fillStyle = "#1f2f4f";
    g.textBaseline = "middle";
    g.textAlign = flip ? "right" : "left";
    g.font = `900 ${Math.round(h * 0.25)}px ${SANS}`;
    const tx = flip ? mx - r * 1.35 : mx + r * 1.35;
    fitText(g, pt ? "DEPÓSITO" : "DEPOT", tx, h * 0.3, w * 0.5);
    g.font = `700 ${Math.round(h * 0.1)}px ${SANS}`;
    g.fillStyle = "#3a4458";
    fitText(g, pt ? "Cargas · Encomendas · Comida" : "Cargo · Parcels · Food", tx, h * 0.5, w * 0.5);
    // (the fleet's word at the back, on the swoosh)
    g.fillStyle = "#fbf6e8";
    g.font = `800 ${Math.round(h * 0.09)}px ${SANS}`;
    g.textAlign = flip ? "left" : "right";
    fitText(
      g,
      kind === "van" ? (pt ? "ENTREGAS" : "DELIVERIES") : pt ? "FROTA DO DEPÓSITO" : "DEPOT FLEET",
      X(w * 0.97),
      h * 0.9,
      w * 0.4,
    );
  });
}

// ── the paving's picture: the plot round the shed (DEPOT_SPAN, 34 × 29 m) ──
const PX = 30; // pixels a metre
const SPAN_W = DEPOT_SPAN.x1 - DEPOT_SPAN.x0;
const SPAN_D = DEPOT_SPAN.z1 - DEPOT_SPAN.z0;
/** canvas x, y of a point of the kit's frame */
const cx = (lx: number) => (lx - DEPOT_SPAN.x0) * PX;
const cy = (lz: number) => (lz - DEPOT_SPAN.z0) * PX;
function asphalt(g: CanvasRenderingContext2D, w: number, h: number, r: () => number) {
  g.fillStyle = "#47494b";
  g.fillRect(0, 0, w, h);
  // (big soft patches lighter and darker: worn, rained on)
  for (let i = 0; i < 60; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (40 + r() * 220) * (PX / 30);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const light = r() < 0.5;
    gr.addColorStop(0, light ? "rgba(110,110,106,0.18)" : "rgba(20,22,24,0.2)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // (its grain: specks of stone)
  const n = Math.floor((w * h) / 18);
  for (let i = 0; i < n; i++) {
    const v = 40 + Math.floor(r() * 90);
    g.fillStyle = `rgba(${v},${v},${v - 4},${0.25 + r() * 0.35})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6);
  }
}
function cracks(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, k = 1) {
  g.strokeStyle = "rgba(18,18,20,0.75)";
  for (let i = 0; i < 26 * k; i++) {
    let x = r() * w;
    let y = r() * h;
    let a = r() * Math.PI * 2;
    g.lineWidth = 1 + r() * 1.4;
    g.beginPath();
    g.moveTo(x, y);
    const steps = 8 + Math.floor(r() * 18);
    for (let s = 0; s < steps; s++) {
      a += (r() - 0.5) * 1.1;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}
/** A painted line, worn: the paint's gaps where wheels run. */
function paint(
  g: CanvasRenderingContext2D,
  r: () => number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wpx: number,
  col: string,
) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.floor(L / 6));
  g.strokeStyle = col;
  g.lineWidth = wpx;
  g.lineCap = "butt";
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    g.globalAlpha = 0.55 + r() * 0.4;
    g.beginPath();
    g.moveTo(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0);
    g.lineTo(x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1);
    g.stroke();
  }
  g.globalAlpha = 1;
}
function paving(pt: boolean): CanvasTexture | null {
  const w = Math.round(SPAN_W * PX);
  const h = Math.round(SPAN_D * PX);
  return picture(`depot-paving|${pt}`, w, h, (g) => {
    const r = rng(157);
    asphalt(g, w, h, r);
    // repair patches: darker rectangles, their edges sealed
    for (let i = 0; i < 9; i++) {
      const pw = (1.5 + r() * 3) * PX;
      const ph = (1 + r() * 2.2) * PX;
      const x = r() * (w - pw);
      const y = cy(DEPOT_YARD.z0) + r() * (h - cy(DEPOT_YARD.z0) - ph);
      g.fillStyle = "rgba(32,33,35,0.55)";
      g.fillRect(x, y, pw, ph);
      g.strokeStyle = "rgba(15,15,16,0.7)";
      g.lineWidth = 3;
      g.strokeRect(x, y, pw, ph);
    }
    cracks(g, w, h, r);
    // oil under where the fleet stands; the wheels' dark tracks along the lanes
    for (const b of DEPOT_BAYS_LOCAL) {
      for (let i = 0; i < 3; i++) {
        const x = cx(b.x + (r() - 0.5) * 1.2);
        const y = cy(b.z + (r() - 0.5) * 1.6);
        const rad = (0.3 + r() * 0.6) * PX;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, "rgba(8,8,10,0.55)");
        gr.addColorStop(1, "rgba(8,8,10,0)");
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(x, y, rad, rad * (0.6 + r() * 0.5), r() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.fillStyle = "rgba(22,23,25,0.18)";
    for (const lz of [16.6, 17.6]) g.fillRect(0, cy(lz), w, 0.5 * PX);
    for (const lx of [-0.9, 0.9]) g.fillRect(cx(lx) - 0.25 * PX, cy(7), 0.5 * PX, cy(22) - cy(7));
    const WHITE = "rgba(236,233,222,1)";
    const YEL = "rgba(232,190,50,1)";
    const line = 0.1 * PX;
    // the fleet's bays: white lines either side, their numbers at the mouth (1–7)
    DEPOT_BAYS_LOCAL.forEach((b, i) => {
      const lorry = i === 4;
      const len = lorry ? 19 : i >= 5 ? 2.4 : i === 3 ? 8 : 5.6;
      const bw = i >= 5 ? 1.3 : 3.2;
      if (lorry) {
        // (the lorry's: its nose at −1.5, its trailer's back at ~−15.9 — shared trailer.ts)
        const x0 = -16.6;
        const len = 15.7;
        for (const s of [-1, 1])
          paint(g, r, cx(x0), cy(b.z + (s * bw) / 2), cx(x0 + len), cy(b.z + (s * bw) / 2), line, WHITE);
        paint(g, r, cx(x0), cy(b.z - bw / 2), cx(x0), cy(b.z + bw / 2), line, WHITE);
        g.save();
        g.translate(cx(x0 + 7.8), cy(b.z));
        g.rotate(-Math.PI / 2);
        g.fillStyle = "rgba(236,233,222,0.8)";
        g.font = `800 ${0.9 * PX}px ${SANS}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.rotate(Math.PI / 2);
        fitText(g, pt ? "CARRETA" : "LORRY", 0, 0, 2.8 * PX);
        g.restore();
      } else {
        const z0 = DEPOT_YARD.z0 + 0.6;
        for (const s of [-1, 1])
          paint(g, r, cx(b.x + (s * bw) / 2), cy(z0), cx(b.x + (s * bw) / 2), cy(z0 + len), line, WHITE);
      }
      g.fillStyle = "rgba(236,233,222,0.82)";
      g.font = `800 ${(i >= 5 ? 0.7 : 1.1) * PX}px ${SANS}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const nz = lorry ? b.z : DEPOT_YARD.z0 + 0.6 + len - (i >= 5 ? 0.5 : 0.9);
      const nx = lorry ? -15.4 : b.x;
      g.fillText(String(i + 1), cx(nx), cy(nz));
    });
    // each dock's apron before its door: a yellow box, hatched; the big door's run out 9 m (its back-in bay)
    for (const x of DEPOT_DOCKS) {
      const dw = x === 0 ? DEPOT_BIG_DOOR.w : DEPOT_SIDE_DOOR.w;
      const L = x === 0 ? 9 : 1.6;
      const x0 = cx(x - dw / 2 - 0.1);
      const x1 = cx(x + dw / 2 + 0.1);
      paint(g, r, x0, cy(7.05), x0, cy(7 + L), line * 1.4, YEL);
      paint(g, r, x1, cy(7.05), x1, cy(7 + L), line * 1.4, YEL);
      paint(g, r, x0, cy(7 + L), x1, cy(7 + L), line * 1.4, YEL);
      g.save();
      g.beginPath();
      g.rect(x0, cy(7.05), x1 - x0, cy(8.6) - cy(7.05));
      g.clip();
      for (let k = -4; k < 12; k++)
        paint(g, r, x0 + k * 0.6 * PX, cy(8.6), x0 + k * 0.6 * PX + 1.55 * PX, cy(7.05), line * 1.2, YEL);
      g.restore();
    }
    // the walkway from the gateway to the hatch: a zebra strip along the yard's middle, then in to the annex
    const wx = (DEPOT_ANNEX.x0 + DEPOT_ANNEX.x1) / 2;
    g.fillStyle = "rgba(236,233,222,0.7)";
    for (let z = 9.6; z < 16.4; z += 0.9) g.fillRect(cx(wx - 0.9), cy(z), 1.8 * PX, 0.45 * PX);
    paint(g, r, cx(wx - 1.05), cy(9.5), cx(wx - 1.05), cy(16.4), line, YEL);
    paint(g, r, cx(wx + 1.05), cy(9.5), cx(wx + 1.05), cy(16.4), line, YEL);
    g.fillStyle = "rgba(232,190,50,0.9)";
    g.font = `800 ${0.55 * PX}px ${SANS}`;
    g.textAlign = "center";
    fitText(g, pt ? "PEDESTRES" : "WALKWAY", cx(wx), cy(16.1), 1.7 * PX);
    // the gateway: in/out arrows and the limit painted in a circle
    const arrow = (x: number, z: number, dir: 1 | -1) => {
      g.save();
      g.translate(cx(x), cy(z));
      g.scale(1, dir);
      g.fillStyle = "rgba(236,233,222,0.78)";
      g.beginPath();
      g.moveTo(-0.18 * PX, 1.6 * PX);
      g.lineTo(0.18 * PX, 1.6 * PX);
      g.lineTo(0.18 * PX, -0.6 * PX);
      g.lineTo(0.5 * PX, -0.6 * PX);
      g.lineTo(0, -1.6 * PX);
      g.lineTo(-0.5 * PX, -0.6 * PX);
      g.lineTo(-0.18 * PX, -0.6 * PX);
      g.closePath();
      g.fill();
      g.restore();
    };
    arrow(1.2, 19.7, 1);
    arrow(13.4, 19.7, -1);
    g.strokeStyle = "rgba(236,233,222,0.8)";
    g.lineWidth = 0.14 * PX;
    g.beginPath();
    g.arc(cx(7.3), cy(19.8), 0.9 * PX, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "rgba(236,233,222,0.8)";
    g.font = `800 ${0.95 * PX}px ${SANS}`;
    g.textBaseline = "middle";
    g.fillText("10", cx(7.3), cy(19.85));
    // (snow blown in along the fence and in the corners; a dusting kept where the plough doesn't go)
    for (let i = 0; i < 900; i++) {
      const edge = r();
      let x: number;
      let y: number;
      if (edge < 0.35) {
        x = r() < 0.5 ? r() * 1.2 * PX : w - r() * 1.2 * PX;
        y = r() * h;
      } else if (edge < 0.6) {
        x = r() * w;
        y = r() * 1.0 * PX;
      } else {
        x = r() * w;
        y = cy(DEPOT_SHED_Z) + r() * 0.5 * PX;
        if (Math.abs(x - cx(0)) < 2 * PX) continue;
      }
      const rad = (0.1 + r() * 0.5) * PX;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, "rgba(232,238,245,0.8)");
      gr.addColorStop(1, "rgba(232,238,245,0)");
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  });
}
const DEPOT_SHED_Z = 7;
/** Where the shed's front's things stand on the land: just out from its wall. */
const FRONT = 7.4;
/** The way in's paving: plain worn asphalt, a stop line at the street (`len` m long, the gateway's width). */
function mouthPicture(len: number): CanvasTexture | null {
  const L = Math.max(1, Math.round(len * 2) / 2);
  const w = Math.round((DEPOT_GATEWAY.x1 - DEPOT_GATEWAY.x0) * 16);
  const h = Math.round(L * 16);
  return picture(`depot-mouth|${L}`, w, h, (g) => {
    const r = rng(158);
    asphalt(g, w, h, r);
    cracks(g, w, h, r, 0.3);
    g.fillStyle = "rgba(236,233,222,0.7)";
    if (L >= 2) g.fillRect(w * 0.5, h - 0.6 * 16, w * 0.48, 0.3 * 16);
  });
}

// ── the signs' pictures ──
function signBox(pt: boolean) {
  // (plan 157) the annex's fascia band, 3.76 × 0.38 m: the mark, the word, what's done there, the way to the window
  return picture(`depot-sign|${pt}`, 1536, 156, (g) => {
    g.fillStyle = "#1f2f4f";
    g.fillRect(0, 0, 1536, 156);
    drawMark(g, 78, 78, 52);
    g.fillStyle = "#fbf6e8";
    g.font = `800 100px ${SANS}`;
    g.textAlign = "left";
    g.textBaseline = "middle";
    fitText(g, pt ? "DESPACHO" : "DISPATCH", 146, 82, 540);
    g.fillStyle = "#e8be32";
    g.fillRect(712, 34, 6, 88);
    g.font = `600 42px ${SANS}`;
    fitText(g, pt ? "Motoristas · Cargas · Contratações" : "Drivers · Loads · Hiring", 744, 80, 480);
    g.fillRect(1250, 34, 6, 88);
    g.fillStyle = "#fbf6e8";
    g.font = `700 50px ${SANS}`;
    g.textAlign = "center";
    fitText(g, `${pt ? "GUICHÊ" : "WINDOW"} ▼`, 1394, 82, 260);
  });
}
function poster(pt: boolean) {
  return picture(`depot-poster|${pt}`, 300, 420, (g) => {
    g.fillStyle = "#f3efe2";
    g.fillRect(0, 0, 300, 420);
    g.fillStyle = "#e8be32";
    g.fillRect(0, 0, 300, 120);
    g.fillStyle = "#1f2f4f";
    g.font = `900 46px ${SANS}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    fitText(g, pt ? "PRECISA-SE" : "DRIVERS", 150, 42, 270);
    fitText(g, pt ? "MOTORISTAS" : "WANTED", 150, 90, 270);
    drawMark(g, 150, 200, 58);
    g.fillStyle = "#2a2a2a";
    g.font = `700 26px ${SANS}`;
    fitText(g, pt ? "Comida · Encomendas" : "Food · Parcels", 150, 292, 270);
    fitText(g, pt ? "Carga · Táxi · Ônibus" : "Cargo · Taxi · Bus", 150, 324, 270);
    g.font = `italic 600 22px ${SANS}`;
    g.fillStyle = "#5a5148";
    fitText(g, pt ? "Peça trabalho aqui no guichê" : "Ask for work at this window", 150, 378, 270);
    // (taped corners)
    g.fillStyle = "rgba(220,205,160,0.8)";
    for (const [x, y, a] of [
      [14, 10, -0.6],
      [286, 10, 0.6],
      [14, 410, 0.6],
      [286, 410, -0.6],
    ] as const) {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillRect(-22, -7, 44, 14);
      g.restore();
    }
  });
}
function pylonFace(name: string, pt: boolean) {
  return picture(`depot-pylon|${name}|${pt}`, 512, 640, (g) => {
    g.fillStyle = "#1f2f4f";
    g.fillRect(0, 0, 512, 640);
    drawMark(g, 256, 128, 92);
    g.fillStyle = "#fbf6e8";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `900 72px ${SANS}`;
    fitText(g, pt ? "DEPÓSITO" : "DEPOT", 256, 276, 470);
    g.font = `700 40px ${SANS}`;
    fitText(g, name.toUpperCase(), 256, 336, 470);
    g.fillStyle = "#e8be32";
    g.fillRect(40, 380, 432, 8);
    g.fillStyle = "#fbf6e8";
    g.font = `600 34px ${SANS}`;
    const lines = pt
      ? ["Comida · Encomendas", "Carga · Táxi · Ônibus", "Motoristas: despacho ▸"]
      : ["Food · Parcels", "Cargo · Taxi · Bus", "Drivers: dispatch ▸"];
    for (const [i, l] of lines.entries()) fitText(g, l, 256, 432 + i * 58, 460);
  });
}
function plate(key: string, w: number, h: number, bg: string, fg: string, lines: string[], sizes: number[]) {
  return picture(key, w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = Math.max(4, h * 0.04);
    g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let y = 0;
    const total = sizes.reduce((a, b) => a + b * 1.25, 0);
    y = (h - total) / 2;
    lines.forEach((l, i) => {
      g.font = `800 ${sizes[i]}px ${SANS}`;
      fitText(g, l, w / 2, y + sizes[i] * 0.62, w * 0.86);
      y += sizes[i] * 1.25;
    });
  });
}
function limitSign() {
  return picture("depot-limit", 256, 256, (g) => {
    g.fillStyle = "#fbf6e8";
    g.beginPath();
    g.arc(128, 128, 124, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#c0281e";
    g.lineWidth = 26;
    g.beginPath();
    g.arc(128, 128, 108, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "#111";
    g.font = `900 104px ${SANS}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("10", 128, 122);
    g.font = `700 30px ${SANS}`;
    g.fillText("km/h", 128, 186);
  });
}
function chainTex(): CanvasTexture | null {
  return picture("depot-chain", 64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = "rgba(190,196,200,1)";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(64, 64);
    g.moveTo(64, 0);
    g.lineTo(0, 64);
    g.stroke();
  });
}
function glowTex(): CanvasTexture | null {
  return picture("depot-pool", 128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "rgba(255,236,196,1)");
    r.addColorStop(0.45, "rgba(255,220,160,0.42)");
    r.addColorStop(1, "rgba(255,210,140,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}

// ── the loads board: lit amber on black, redrawn when what's on it changes ──
const BOARD_W = 1024;
const BOARD_H = 352;
function drawBoard(g: CanvasRenderingContext2D, rows: string[][], head: string, note: string) {
  g.fillStyle = "#050505";
  g.fillRect(0, 0, BOARD_W, BOARD_H);
  g.textBaseline = "middle";
  g.fillStyle = "#ffb43c";
  g.font = `700 40px "Courier New", ui-monospace, monospace`;
  g.textAlign = "left";
  fitText(g, head, 28, 34, 700);
  g.textAlign = "right";
  fitText(g, note, BOARD_W - 28, 34, 280);
  g.fillStyle = "rgba(255,180,60,0.5)";
  g.fillRect(24, 62, BOARD_W - 48, 3);
  const few = rows.length <= 3;
  const fs = few ? 50 : 34;
  const step = few ? 76 : 42;
  g.font = `700 ${fs}px "Courier New", ui-monospace, monospace`;
  rows.slice(0, 6).forEach((r, i) => {
    const y = (few ? 120 : 96) + i * step;
    g.fillStyle = i % 2 ? "#ffa82a" : "#ffbe52";
    g.textAlign = "left";
    if (!r[0] && !r[2]) {
      g.textAlign = "center";
      fitText(g, r[1], BOARD_W / 2, y, BOARD_W - 80);
      return;
    }
    fitText(g, r[0], 28, y, 190);
    fitText(g, r[1], 230, y, 560);
    g.textAlign = "right";
    fitText(g, r[2], BOARD_W - 28, y, 200);
  });
  // (the LED's dots: a fine dark grid over it)
  g.fillStyle = "rgba(0,0,0,0.35)";
  for (let x = 0; x < BOARD_W; x += 4) g.fillRect(x, 0, 1, BOARD_H);
  for (let y = 0; y < BOARD_H; y += 4) g.fillRect(0, y, BOARD_W, 1);
}
const KIND_WORDS: Record<string, [string, string]> = {
  food: ["FOOD", "COMIDA"],
  parcels: ["PARCELS", "ENCOMENDA"],
  cargo: ["CARGO", "CARGA"],
  taxi: ["TAXI", "TÁXI"],
  bus: ["BUS", "ÔNIBUS"],
};
/** What the board says: the loads I'd see on duty (the server's board), else why there are none. */
export function boardLines(view: TransportView | null, pt: boolean): { head: string; note: string; rows: string[][] } {
  const head = pt ? "CARGAS · DEPÓSITO" : "LOADS · DEPOT";
  const loads: BoardLoad[] = view?.board ?? [];
  if (!view?.duty)
    return {
      head,
      note: "",
      rows: pt
        ? [
            ["", "PRECISA-SE DE MOTORISTAS", ""],
            ["", "PEÇA TRABALHO NO GUICHÊ", ""],
            ["", "CONTRATADO? ENTRE EM SERVIÇO", ""],
          ]
        : [
            ["", "DRIVERS WANTED", ""],
            ["", "ASK AT THE WINDOW", ""],
            ["", "HIRED? GO ON DUTY", ""],
          ],
    };
  if (!loads.length)
    return {
      head,
      note: pt ? "0 CARGAS" : "0 LOADS",
      rows: [["", pt ? "SEM CARGAS AGORA" : "NO LOADS RIGHT NOW", ""]],
    };
  return {
    head,
    note: `${loads.length} ${pt ? "CARGAS" : "LOADS"}`,
    rows: loads.map((l) => [
      KIND_WORDS[l.kind]?.[pt ? 1 : 0] ?? l.kind.toUpperCase(),
      `> ${(l.to[0] ? stopName(l.to[0], pt) : stopName(l.from, pt)).toUpperCase()}`,
      `§${Math.round(l.pay)}`,
    ]),
  };
}

// ── the materials (shared by every depot) ──
export class DepotMats {
  readonly metal = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.8 });
  readonly matte = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 });
  readonly gloss = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.1 });
  readonly glass = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  readonly glow = new MeshBasicMaterial({ vertexColors: true });
  readonly red = new MeshBasicMaterial({ color: 0x5a1410 });
  readonly green = new MeshBasicMaterial({ color: 0x38e070 });
  readonly chain = new MeshStandardMaterial({
    color: 0xb8bec2,
    roughness: 0.45,
    metalness: 0.7,
    alphaTest: 0.5,
    side: DoubleSide,
  });
  readonly paving = new MeshStandardMaterial({
    roughness: 0.92,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  readonly mouth = new MeshStandardMaterial({
    roughness: 0.92,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  readonly snow = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  readonly pool = new MeshBasicMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    opacity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  /** lit faces (the sign box, the pylon, the board): their pictures' own colours, brighter at night */
  lit: MeshBasicMaterial[] = [];
  painted: MeshStandardMaterial[] = [];
  private night = -1;
  constructor(view: ThirdPersonView) {
    for (const m of [this.metal, this.matte, this.gloss, this.glass, this.chain, this.paving, this.mouth, this.snow]) {
      view.light.patch(m);
      adoptLife(m);
    }
    this.chain.map = chainTex();
    if (this.chain.map) {
      this.chain.map.wrapS = this.chain.map.wrapT = RepeatWrapping;
      // (its own copy, repeated: the fence's runs set it by their UVs)
    }
    this.pool.map = glowTex();
  }
  /** A picture drawn lit (brighter at night). */
  litFace(map: Texture | null): MeshBasicMaterial {
    const m = new MeshBasicMaterial({ map, color: 0xd8d8d8 });
    m.userData.face = true;
    if (this.night > 0.25) m.color.setScalar(1.15);
    this.lit.push(m);
    return m;
  }
  /** A picture painted on a plate (lit by the sky like the rest). */
  paintedFace(map: Texture | null, view: ThirdPersonView): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.05 });
    m.userData.face = true;
    view.light.patch(m);
    adoptLife(m);
    this.painted.push(m);
    return m;
  }
  /** The hour's light: the lamps lit, the signs brighter, the pools on. */
  setNight(n: number) {
    const k = Math.round(n * 20) / 20;
    if (k === this.night) return;
    this.night = k;
    const on = k > 0.25;
    this.glow.color.setScalar(on ? 1.6 : 0.62);
    this.red.color.setHex(on ? 0x6a1712 : 0x4a1410);
    this.green.color.setHex(on ? 0x52ff8a : 0x2aa050);
    for (const m of this.lit) m.color.setScalar(on ? 1.15 : 0.82);
    // (the office lit inside: its glass glows warm)
    this.glass.emissive.setRGB(on ? 0.55 : 0, on ? 0.45 : 0, on ? 0.3 : 0);
    this.glass.opacity = on ? 0.5 : 0.32;
    this.pool.opacity = on ? 0.55 * Math.min(1, (k - 0.25) / 0.35) : 0;
  }
  dispose() {
    for (const m of [
      this.metal,
      this.matte,
      this.gloss,
      this.glass,
      this.glow,
      this.red,
      this.green,
      this.chain,
      this.paving,
      this.mouth,
      this.snow,
      this.pool,
      ...this.lit,
      ...this.painted,
    ])
      m.dispose();
  }
}

/** One depot's dressing, built from the kit's models. */
export interface DepotLook {
  g: Group;
  /** the loads board's picture and what's on it now */
  board: { tex: CanvasTexture; ctx: CanvasRenderingContext2D; said: string } | null;
}

/** Each placed thing: the root's name, where (the kit's frame, ground up `dy`), turned (`a`, its front +z). */
interface Put {
  name: string;
  x: number;
  z: number;
  a: number;
  dy?: number;
}

/** (plan 157) The land under a depot's plot and its way in, as a key (to 5 cm): God mode raising or lowering it there
 *  makes its look again — its things and paving stood on the land as it was. */
export function groundKey(k: Kit, G: G): string {
  const c = Math.cos(k.turn);
  const sn = Math.sin(k.turn);
  const out: number[] = [];
  for (const lx of [-16, -8, 0, 8, 16])
    for (const lz of [-6, 1, 8, 15, 22, 25]) {
      const x = k.x + lx * c + lz * sn;
      const z = k.z - lx * sn + lz * c;
      out.push(Math.round(G.terrainAt(x, z) * 20));
    }
  return out.join(",");
}

/** A depot as the models draw it. */
export function buildDepotLook(
  k: Kit,
  G: G,
  M: Models,
  mats: DepotMats,
  view: ThirdPersonView,
  pt: boolean,
): DepotLook {
  const g = new Group();
  g.name = `depot-look-${k.key}`;
  const c = Math.cos(k.turn);
  const sn = Math.sin(k.turn);
  const at = (lx: number, lz: number): [number, number] => [k.x + lx * c + lz * sn, k.z - lx * sn + lz * c];
  const ground = (lx: number, lz: number) => {
    const [x, z] = at(lx, lz);
    return G.terrainAt(x, z);
  };
  const mouth = G.depotMouth(k);
  // what's placed: the annex and the board on the shed's front, the docks, the yard's things, the pylon, the gate
  const puts: Put[] = [];
  const A = DEPOT_ANNEX;
  puts.push({ name: "annex", x: (A.x0 + A.x1) / 2, z: (A.z0 + A.z1) / 2, a: 0 });
  puts.push({ name: "board", x: (A.x0 + A.x1) / 2, z: A.z0 + 0.02, a: 0 });
  for (const x of DEPOT_DOCKS) puts.push({ name: x === 0 ? "dockframe" : "dockdoor", x, z: 7.02, a: 0 });
  for (const p of DEPOT_PROPS)
    puts.push({ name: p.kind === "palletload" ? "palletload" : p.kind, x: p.x, z: p.z, a: p.a });
  // (out by the way in, or past the west fence when a street's right there — grounds.ts depotPylon)
  const P = G.depotPylon(k);
  puts.push({ name: "pylon", x: P.x, z: P.z, a: P.a });
  puts.push({ name: "gate", x: DEPOT_GATE.x, z: DEPOT_GATE.z, a: 0 });
  const by = new Map<Bucket, BufferGeometry[]>();
  const m4 = new Matrix4();
  for (const p of puts) {
    const model = M.get(p.name);
    if (!model) continue;
    // (a wall-hung one on the ground at the wall's middle; the rest each on its own ground)
    const [x, z] = at(p.x, p.z);
    const onFront = p.name === "annex" || p.name === "board" || p.name.startsWith("dock");
    const y = (onFront ? ground(p.name === "board" ? (A.x0 + A.x1) / 2 : p.x, FRONT) : G.terrainAt(x, z)) + (p.dy ?? 0);
    m4.makeRotationY(p.a + k.turn).setPosition(x, y, z);
    for (const [b, geo] of model) {
      const l = by.get(b) ?? [];
      l.push(geo.clone().applyMatrix4(m4));
      by.set(b, l);
    }
  }
  // the fence: posts every ≤3 m, a top rail, its chain-link (UVs a metre a repeat… the mesh's 0.5 m diamonds)
  const fenceGeo: BufferGeometry[] = [];
  const chainGeo: BufferGeometry[] = [];
  for (const f of DEPOT_FENCE) {
    const L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0);
    const n = Math.max(1, Math.ceil(L / 3));
    const ry = Math.atan2(-(f.z1 - f.z0), f.x1 - f.x0) + k.turn;
    for (let i = 0; i <= n; i++) {
      const lx = f.x0 + ((f.x1 - f.x0) * i) / n;
      const lz = f.z0 + ((f.z1 - f.z0) * i) / n;
      const [x, z] = at(lx, lz);
      const y = G.terrainAt(x, z);
      fenceGeo.push(
        tinted(
          new CylinderGeometry(0.035, 0.04, DEPOT_FENCE_H + 0.3, 8).translate(
            x,
            y + (DEPOT_FENCE_H + 0.3) / 2 - 0.2,
            z,
          ),
          0x7d8287,
        ),
      );
      if (i === n) continue;
      const mx = f.x0 + ((f.x1 - f.x0) * (i + 0.5)) / n;
      const mz = f.z0 + ((f.z1 - f.z0) * (i + 0.5)) / n;
      const [wx, wz] = at(mx, mz);
      const seg = L / n;
      const y0 = Math.min(
        G.terrainAt(x, z),
        ground(f.x0 + ((f.x1 - f.x0) * (i + 1)) / n, f.z0 + ((f.z1 - f.z0) * (i + 1)) / n),
      );
      const ym = G.terrainAt(wx, wz);
      fenceGeo.push(
        tinted(
          new CylinderGeometry(0.022, 0.022, seg, 6)
            .rotateZ(Math.PI / 2)
            .rotateY(ry)
            .translate(wx, ym + DEPOT_FENCE_H, wz),
          0x8a9095,
        ),
      );
      const plane = new PlaneGeometry(seg, DEPOT_FENCE_H - 0.06);
      const uv = plane.getAttribute("uv");
      for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * seg * 2, uv.getY(v) * (DEPOT_FENCE_H - 0.06) * 2);
      chainGeo.push(
        plane
          .toNonIndexed()
          .rotateY(ry)
          .translate(wx, Math.min(y0, ym) + (DEPOT_FENCE_H - 0.06) / 2 + 0.04, wz),
      );
      plane.dispose();
    }
  }
  if (fenceGeo.length) {
    const l = by.get("metal") ?? [];
    l.push(...fenceGeo);
    by.set("metal", l);
  }
  // (the gate's leaf's own mesh: its UVs 0–1, repeated its size)
  const gateChain = by.get("chain");
  if (gateChain)
    for (const geo of gateChain) {
      const uv = geo.getAttribute("uv");
      if (!uv) continue;
      for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * DEPOT_GATE.L * 2, uv.getY(v) * DEPOT_GATE.h * 2);
    }
  if (chainGeo.length) by.set("chain", [...(by.get("chain") ?? []), ...chainGeo]);
  // the snow the plough pushed: piles in the corners and by the fence, windrows along the way in
  const snow: BufferGeometry[] = [];
  const r = rng(k.x * 31 + k.z * 17 + 157);
  const pile = (lx: number, lz: number, sx: number, sy: number, sz: number, ry = 0) => {
    // (welded so it's shaded smooth, as soft snow is)
    const ico = new IcosahedronGeometry(1, 3);
    ico.deleteAttribute("uv");
    ico.deleteAttribute("normal");
    const geo = mergeVertices(ico);
    ico.dispose();
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = 0.85 + 0.3 * Math.sin(x * 3.1 + z * 2.3 + lx) * Math.cos(y * 2.7 + lz);
      pos.setXYZ(i, x * sx * n, Math.max(-0.2, y) * sy * n, z * sz * n);
    }
    geo.computeVertexNormals();
    geo.setAttribute("uv", new Float32BufferAttribute(new Float32Array(pos.count * 2), 2));
    const [x, z] = at(lx, lz);
    snow.push(tinted(geo.rotateY(ry + k.turn).translate(x, G.terrainAt(x, z) - 0.12, z), 0xe9eef4));
  };
  pile(-15.6, -5.4, 1.4, 0.9, 1.1, 0.3);
  pile(15.4, -4.9, 1.2, 0.8, 1.3, -0.4);
  pile(16.1, 14.2, 0.9, 0.75, 1.8, 0.1);
  pile(-16.1, 15.6, 0.9, 0.7, 1.6, 0.2);
  pile(-16.2, 6.6, 0.8, 0.6, 1.2, -0.2);
  if (mouth) {
    const len = mouth.len;
    for (let t = 0.6; t < len + 0.6; t += 1.5) {
      // (the west side's clear of the gate's end and the pylon's plinth)
      const lz = DEPOT_YARD.z1 + t;
      if (t > 1.5 && Math.abs(lz - P.z) > 1.8)
        pile(DEPOT_GATEWAY.x0 - 0.7, lz, 0.7 + r() * 0.3, 0.45 + r() * 0.2, 1.0, r());
      pile(DEPOT_GATEWAY.x1 + 0.7, lz, 0.7 + r() * 0.3, 0.45 + r() * 0.2, 1.0, r());
    }
  }
  if (snow.length) {
    const s = mergeGeometries(snow, false);
    for (const p of snow) p.dispose();
    if (s) {
      const m = new Mesh(s, mats.snow);
      m.receiveShadow = m.castShadow = true;
      g.add(m);
    }
  }
  // the merged draws
  const matOf: Record<Bucket, MeshStandardMaterial | MeshBasicMaterial> = {
    metal: mats.metal,
    matte: mats.matte,
    gloss: mats.gloss,
    glass: mats.glass,
    glow: mats.glow,
    red: mats.red,
    green: mats.green,
    chain: mats.chain,
  };
  for (const b of BUCKETS) {
    const l = by.get(b);
    if (!l?.length) continue;
    // (the chain-link's UVs kept; the rest only positions, normals, colours)
    if (b !== "chain") for (const geo of l) if (geo.getAttribute("uv")) geo.deleteAttribute("uv");
    if (b === "chain") for (const geo of l) if (geo.getAttribute("color")) geo.deleteAttribute("color");
    const geo = mergeGeometries(l, false);
    for (const p of l) p.dispose();
    if (!geo) continue;
    const m = new Mesh(geo, matOf[b]);
    m.castShadow = b === "metal" || b === "matte" || b === "gloss" || b === "chain";
    m.receiveShadow = b !== "glow" && b !== "red" && b !== "green";
    m.name = `depot-${b}`;
    g.add(m);
  }
  // the paving: the plot round the shed (a grid on the land a metre a cell) and the way in
  const grid = (x0: number, z0: number, x1: number, z1: number, mat: MeshStandardMaterial, map: Texture | null) => {
    const nx = Math.max(1, Math.round(x1 - x0));
    const nz = Math.max(1, Math.round(z1 - z0));
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const lx = x0 + ((x1 - x0) * i) / nx;
        const lz = z0 + ((z1 - z0) * j) / nz;
        const [x, z] = at(lx, lz);
        pos.push(x, G.terrainAt(x, z) + 0.03, z);
        uv.push(i / nx, 1 - j / nz);
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const p = j * (nx + 1) + i;
        idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
      }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // (the winding as the land's: a quarter turn keeps it; facing up whatever the turn)
    const n = geo.getAttribute("normal");
    if (n.count && n.getY(0) < 0) {
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      geo.setIndex(idx);
      geo.computeVertexNormals();
    }
    if (map && mat.map !== map) {
      mat.map = map;
      mat.needsUpdate = true;
    }
    const m = new Mesh(geo, mat);
    m.receiveShadow = true;
    m.renderOrder = -1;
    m.name = "depot-paving";
    g.add(m);
  };
  grid(DEPOT_SPAN.x0, DEPOT_SPAN.z0, DEPOT_SPAN.x1, DEPOT_SPAN.z1, mats.paving, paving(pt));
  if (mouth) {
    // (each depot's way in its own length: its own material when it differs from the first's)
    const tex = mouthPicture(mouth.len);
    const mm = mats.mouth.map && mats.mouth.map !== tex ? mats.mouth.clone() : mats.mouth;
    if (mm !== mats.mouth) {
      mm.userData.face = true;
      view.light.patch(mm);
      adoptLife(mm);
      mats.painted.push(mm);
    }
    grid(DEPOT_GATEWAY.x0, DEPOT_YARD.z1, DEPOT_GATEWAY.x1, DEPOT_YARD.z1 + mouth.len, mm, tex);
  }
  // the faces: pictures on planes at their places (shared sizes with depot.py)
  const face = (
    mat: MeshBasicMaterial | MeshStandardMaterial,
    w: number,
    h: number,
    lx: number,
    ly: number,
    lz: number,
    ry = 0,
    wallZ?: number,
  ) => {
    const m = new Mesh(new PlaneGeometry(w, h), mat);
    const [x, z] = at(lx, lz);
    const base = wallZ !== undefined ? ground(lx, wallZ) : G.terrainAt(x, z);
    m.position.set(x, base + ly, z);
    m.rotation.y = ry + k.turn;
    g.add(m);
    return m;
  };
  const ax = (A.x0 + A.x1) / 2;
  const az = (A.z0 + A.z1) / 2;
  // the sign band across the annex's fascia, just over the canopy: its face 1.105 out from the annex's middle (depot.py
  // signFace)
  face(mats.litFace(signBox(pt)), 3.76, 0.38, ax, 2.89, az + 1.108, 0, FRONT);
  // the poster beside the hatch
  face(mats.paintedFace(poster(pt), view), 0.42, 0.59, ax + 1.25, 1.6, az + 1.004, 0, FRONT);
  // the docks' numbers: on the side doors' head boxes, beside the big door
  DEPOT_DOCKS.forEach((x, i) => {
    const tex = plate(`depot-dock-${i}|${pt}`, 256, 96, "#111", "#e8be32", [`${pt ? "DOCA" : "DOCK"} ${i + 1}`], [56]);
    if (x === 0) face(mats.paintedFace(tex, view), 0.7, 0.26, x + 3.5, 2.45, 7.04, 0, FRONT);
    else face(mats.paintedFace(tex, view), 0.8, 0.3, x, DEPOT_SIDE_DOOR.h + 0.56, 7.02 + 0.505, 0, FRONT);
  });
  // the pylon's two faces (depot.py: its cabinet ±0.2 deep, the faces 1.86 × 2.36 from 2.87)
  const pf = mats.litFace(pylonFace(k.name ?? (pt ? "Transportes" : "Haulage"), pt));
  {
    const [x, z] = at(P.x, P.z);
    const y = G.terrainAt(x, z) + 4.05;
    for (const s of [1, -1]) {
      const m = new Mesh(new PlaneGeometry(1.84, 2.32), pf);
      const ry = P.a + k.turn + (s < 0 ? Math.PI : 0);
      m.position.set(x + Math.sin(ry) * 0.21, y, z + Math.cos(ry) * 0.21);
      m.rotation.y = ry;
      g.add(m);
    }
  }
  // posts with plates: the limit by the gateway's east side, "drivers to dispatch" at its west end
  const post = (lx: number, lz: number, h: number) => {
    const [x, z] = at(lx, lz);
    const geo = tinted(new CylinderGeometry(0.035, 0.035, h, 8).translate(x, G.terrainAt(x, z) + h / 2, z), 0x8a9095);
    const m = new Mesh(geo, mats.metal);
    m.castShadow = true;
    g.add(m);
  };
  // (in from the east flood's footing at 16.4, 21.35)
  post(15.3, 21.6, 2.5);
  face(mats.paintedFace(limitSign(), view), 0.6, 0.6, 15.3, 2.15, 21.64, 0);
  const report = plate(
    `depot-report|${pt}`,
    512,
    256,
    "#f4f1e6",
    "#1f2f4f",
    pt ? ["MOTORISTAS", "apresentem-se no", "DESPACHO ◂"] : ["DRIVERS", "report to", "DISPATCH ◂"],
    [62, 40, 62],
  );
  // (just in the gateway's west side, clear of the gate's end and the lorry's nose)
  post(DEPOT_GATEWAY.x0 + 0.7, 21.7, 2.6);
  face(mats.paintedFace(report, view), 1.3, 0.65, DEPOT_GATEWAY.x0 + 0.7, 2.05, 21.74, 0);
  // the lights' pools on the paving at night: under the floods' heads, the canopy, the docks' wall floods
  const pools: [number, number, number][] = [[ax, az + 1.5, 2.6]];
  for (const x of DEPOT_DOCKS) pools.push([x, 9.2, 3.6]);
  for (const p of DEPOT_PROPS)
    if (p.kind === "flood") {
      // (its heads aim out 0.75 rad down from 7.6 m: their pools ~5–6 m out)
      pools.push([p.x + Math.sin(p.a) * 5.5, p.z + Math.cos(p.a) * 5.5, 7.5]);
    }
  for (const [lx, lz, rad] of pools) {
    const [x, z] = at(lx, lz);
    const m = new Mesh(new PlaneGeometry(rad * 2, rad * 2).rotateX(-Math.PI / 2), mats.pool);
    m.position.set(x, G.terrainAt(x, z) + 0.1, z);
    m.renderOrder = 3;
    m.name = "depot-pool";
    g.add(m);
  }
  // the loads board's face: its own picture, redrawn when what it says changes (board())
  let board: DepotLook["board"] = null;
  if (typeof document !== "undefined") {
    const cv = document.createElement("canvas");
    cv.width = BOARD_W;
    cv.height = BOARD_H;
    const ctx = cv.getContext("2d");
    if (ctx) {
      const tex = new CanvasTexture(cv);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = 8;
      const bm = mats.litFace(tex);
      bm.userData.own = true;
      face(bm, 2.56, 0.88, ax, 4.225, A.z0 + 0.02 + 0.125, 0, FRONT);
      board = { tex, ctx, said: "" };
    }
  }
  return { g, board };
}

/** The board's picture brought up to date (only when what it says changed). */
export function sayOnBoard(look: DepotLook, view: TransportView | null, pt: boolean) {
  const b = look.board;
  if (!b) return;
  const l = boardLines(view, pt);
  const said = JSON.stringify(l);
  if (said === b.said) return;
  b.said = said;
  drawBoard(b.ctx, l.rows, l.head, l.note);
  b.tex.needsUpdate = true;
}

/** A depot's look let go (its geometry; its faces' materials and its board's picture; the shared ones stay). */
export function dropDepotLook(look: DepotLook, mats: DepotMats) {
  look.g.removeFromParent();
  look.g.traverse((o: Object3D) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    const mat = m.material as MeshBasicMaterial & MeshStandardMaterial;
    if (!mat.userData?.face) return;
    mats.lit = mats.lit.filter((x) => x !== mat);
    mats.painted = mats.painted.filter((x) => x !== mat);
    if (mat.userData.own) mat.map?.dispose();
    mat.dispose();
  });
}
