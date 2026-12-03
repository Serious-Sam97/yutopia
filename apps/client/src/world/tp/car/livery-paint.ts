import {
  type Emblem,
  type Livery,
  type LiveryItem,
  liveryItems,
  type ZoneInfo,
  zoneBase,
} from "@yutopia/shared/car/livery";
import { CanvasTexture, SRGBColorSpace } from "three";

// The livery painter (docs/plan/160-liveries.md, phase 3): a design's picture for one of a model's zones, painted on
// a canvas from what shared car/livery.ts lays out on it in metres — at one scale across and up, so nothing's
// stretched — once per design, zone size and language, and shared by every vehicle wearing it. The zones are the
// model's own (tools/art/cars/zones.py): their UVs run 0–1 across each, its picture's top at the zone's top (a
// glTF's UVs: flipY off). The same painter draws the depot's signs (F6b: depot3d.ts).

export const SANS = `"Helvetica Neue", "Arial Narrow", Arial, sans-serif`;
/** pixels a metre at most (a car's door ~ 400 px across; a box's side as much as fits 2048) */
const PPM = 220;
const MAX = 2048;

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

/** A line of text drawn no wider than `max` (squeezed across if it must be: never cut off). */
export function fitText(g: CanvasRenderingContext2D, s: string, x: number, y: number, max: number) {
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

/** An emblem of the set at (x, y), radius `s`: its ground a disc of `on`, its sign in `ink` (canvas px). */
export function drawEmblem(
  g: CanvasRenderingContext2D,
  e: Emblem,
  x: number,
  y: number,
  s: number,
  ink: string,
  on: string,
  letter = "",
) {
  g.save();
  g.translate(x, y);
  g.fillStyle = on;
  g.beginPath();
  g.arc(0, 0, s, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.lineJoin = "round";
  g.lineCap = "round";
  const b = s * 0.5;
  const poly = (pts: number[][], fill = true) => {
    g.beginPath();
    for (const [i, [px, py]] of pts.entries()) {
      if (i) g.lineTo(px * b, py * b);
      else g.moveTo(px * b, py * b);
    }
    g.closePath();
    if (fill) g.fill();
    else g.stroke();
  };
  const star = (r: number, cy = 0) => {
    const pts: number[][] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const k = i % 2 ? r * 0.42 : r;
      pts.push([Math.cos(a) * k, cy + Math.sin(a) * k]);
    }
    poly(pts);
  };
  switch (e) {
    case "parcel": {
      // (a parcel in three-quarter view, an arrow sweeping round it: the depot's)
      const q = s * 0.42;
      g.lineWidth = s * 0.12;
      g.beginPath();
      g.moveTo(-q, -q * 0.3);
      g.lineTo(0, -q * 0.75);
      g.lineTo(q, -q * 0.3);
      g.lineTo(q, q * 0.55);
      g.lineTo(0, q);
      g.lineTo(-q, q * 0.55);
      g.closePath();
      g.moveTo(-q, -q * 0.3);
      g.lineTo(0, q * 0.15);
      g.lineTo(q, -q * 0.3);
      g.moveTo(0, q * 0.15);
      g.lineTo(0, q);
      g.stroke();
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
      break;
    }
    case "star":
      star(1.35);
      break;
    case "shield":
      poly([
        [-1.15, -1.2],
        [1.15, -1.2],
        [1.15, 0.1],
        [0, 1.4],
        [-1.15, 0.1],
      ]);
      g.fillStyle = on;
      star(0.75, -0.05);
      break;
    case "bolt":
      poly([
        [0.3, -1.5],
        [-0.85, 0.2],
        [-0.05, 0.2],
        [-0.35, 1.5],
        [0.85, -0.25],
        [0.05, -0.25],
      ]);
      break;
    case "leaf":
      g.beginPath();
      g.moveTo(-1.1 * b, 1.1 * b);
      g.quadraticCurveTo(-1.2 * b, -1.0 * b, 1.2 * b, -1.2 * b);
      g.quadraticCurveTo(1.0 * b, 1.0 * b, -1.1 * b, 1.1 * b);
      g.fill();
      g.strokeStyle = on;
      g.lineWidth = s * 0.07;
      g.beginPath();
      g.moveTo(-1.1 * b, 1.1 * b);
      g.lineTo(0.7 * b, -0.7 * b);
      g.stroke();
      break;
    case "wave":
      g.lineWidth = s * 0.13;
      for (const dy of [-0.6, 0, 0.6]) {
        g.beginPath();
        for (let i = 0; i <= 24; i++) {
          const px = -1.3 + (2.6 * i) / 24;
          const py = dy + Math.sin(px * 3) * 0.22;
          if (i) g.lineTo(px * b, py * b);
          else g.moveTo(px * b, py * b);
        }
        g.stroke();
      }
      break;
    case "peak":
      poly([
        [-1.5, 1.0],
        [-0.3, -1.1],
        [0.3, -0.1],
        [0.65, -0.6],
        [1.5, 1.0],
      ]);
      g.fillStyle = on;
      poly([
        [-0.3, -1.1],
        [-0.62, -0.55],
        [-0.3, -0.7],
        [-0.05, -0.55],
      ]);
      break;
    case "fish":
      g.beginPath();
      g.ellipse(-0.15 * b, 0, 1.0 * b, 0.6 * b, 0, 0, Math.PI * 2);
      g.fill();
      poly([
        [0.7, 0],
        [1.45, -0.6],
        [1.45, 0.6],
      ]);
      g.fillStyle = on;
      g.beginPath();
      g.arc(-0.65 * b, -0.12 * b, 0.12 * b, 0, Math.PI * 2);
      g.fill();
      break;
    case "deer": {
      // (a stag's head: its face, its antlers)
      poly([
        [-0.45, -0.3],
        [0.45, -0.3],
        [0.15, 1.2],
        [-0.15, 1.2],
      ]);
      g.lineWidth = s * 0.1;
      for (const sg of [-1, 1]) {
        g.beginPath();
        g.moveTo(sg * 0.3 * b, -0.35 * b);
        g.quadraticCurveTo(sg * 1.2 * b, -0.6 * b, sg * 1.1 * b, -1.45 * b);
        g.moveTo(sg * 0.75 * b, -0.62 * b);
        g.lineTo(sg * 0.45 * b, -1.25 * b);
        g.moveTo(sg * 1.05 * b, -0.95 * b);
        g.lineTo(sg * 1.45 * b, -1.15 * b);
        g.stroke();
      }
      break;
    }
    case "wrench":
      g.rotate(-Math.PI / 4);
      g.fillRect(-0.18 * b, -0.6 * b, 0.36 * b, 1.9 * b);
      g.beginPath();
      g.arc(0, -0.8 * b, 0.55 * b, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = on;
      g.fillRect(-0.17 * b, -1.45 * b, 0.34 * b, 0.6 * b);
      break;
    case "cup":
      g.fillRect(-0.85 * b, -0.35 * b, 1.3 * b, 1.35 * b);
      g.lineWidth = s * 0.1;
      g.beginPath();
      g.arc(0.55 * b, 0.3 * b, 0.35 * b, -Math.PI / 2, Math.PI / 2);
      g.stroke();
      for (const dx of [-0.5, -0.1, 0.3]) {
        g.beginPath();
        g.moveTo(dx * b, -0.6 * b);
        g.quadraticCurveTo((dx + 0.2) * b, -0.95 * b, dx * b, -1.3 * b);
        g.stroke();
      }
      break;
    case "flake":
      g.lineWidth = s * 0.1;
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate((i * Math.PI) / 3);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -1.4 * b);
        g.moveTo(0, -0.85 * b);
        g.lineTo(-0.35 * b, -1.15 * b);
        g.moveTo(0, -0.85 * b);
        g.lineTo(0.35 * b, -1.15 * b);
        g.stroke();
        g.restore();
      }
      break;
    case "sun":
      g.beginPath();
      g.arc(0, 0, 0.7 * b, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = s * 0.09;
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        g.beginPath();
        g.moveTo(Math.cos(a) * 0.95 * b, Math.sin(a) * 0.95 * b);
        g.lineTo(Math.cos(a) * 1.4 * b, Math.sin(a) * 1.4 * b);
        g.stroke();
      }
      break;
    case "crown":
      poly([
        [-1.3, 0.9],
        [-1.3, -0.6],
        [-0.65, 0.05],
        [0, -1.0],
        [0.65, 0.05],
        [1.3, -0.6],
        [1.3, 0.9],
      ]);
      break;
    case "heart":
      g.beginPath();
      g.moveTo(0, 1.2 * b);
      g.bezierCurveTo(-1.8 * b, 0, -1.0 * b, -1.5 * b, 0, -0.6 * b);
      g.bezierCurveTo(1.0 * b, -1.5 * b, 1.8 * b, 0, 0, 1.2 * b);
      g.fill();
      break;
    case "letter":
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `900 ${Math.round(s * 1.25)}px ${SANS}`;
      g.fillText((letter || "?").toUpperCase(), 0, s * 0.06);
      break;
  }
  g.restore();
}

/** What's laid out on a picture `W` × `H` px, `s` px a metre (from its bottom-left, y up). */
export function drawItems(g: CanvasRenderingContext2D, items: LiveryItem[], s: number, H: number) {
  const X = (x: number) => x * s;
  const Y = (y: number) => H - y * s;
  for (const it of items) {
    switch (it.k) {
      case "rect":
        g.fillStyle = hex(it.c);
        g.fillRect(X(it.x), Y(it.y + it.h), it.w * s, it.h * s);
        break;
      case "checker": {
        const sq = it.h / it.rows;
        const n = Math.ceil(it.w / sq);
        for (let r = 0; r < it.rows; r++)
          for (let c = 0; c < n; c++) {
            g.fillStyle = hex((r + c) % 2 ? it.c2 : it.c1);
            const x0 = it.x + c * sq;
            g.fillRect(X(x0), Y(it.y + (r + 1) * sq), Math.min(sq, it.x + it.w - x0) * s + 0.5, sq * s + 0.5);
          }
        break;
      }
      case "swoosh": {
        // (filled under a curve that runs flat from its foot and sweeps up to its far end)
        const curve = (lift: number, move: boolean) => {
          const dx = it.x1 - it.x0;
          const dy = it.y1 - it.y0;
          if (move) g.moveTo(X(it.x0), Y(it.y0 + lift));
          else g.lineTo(X(it.x0), Y(it.y0 + lift));
          g.bezierCurveTo(
            X(it.x0 + dx * 0.45),
            Y(it.y0 - dy * 0.1 + lift),
            X(it.x0 + dx * 0.7),
            Y(it.y0 + dy * 0.45 + lift),
            X(it.x1),
            Y(it.y1 + lift),
          );
        };
        g.fillStyle = hex(it.c);
        g.beginPath();
        g.moveTo(X(it.x0), Y(0));
        curve(0, false);
        g.lineTo(X(it.x1), Y(0));
        g.closePath();
        g.fill();
        if (it.line) {
          g.strokeStyle = hex(it.line.c);
          g.lineWidth = it.line.w * s;
          g.beginPath();
          curve(it.line.gap, true);
          g.stroke();
        }
        break;
      }
      case "text": {
        g.fillStyle = hex(it.c);
        g.textBaseline = "middle";
        g.textAlign = it.align === "l" ? "left" : it.align === "r" ? "right" : "center";
        // (its size is the capitals' height: the font's em a third more)
        g.font = `${it.weight} ${Math.max(6, Math.round(it.size * s * 1.38))}px ${SANS}`;
        fitText(g, it.s, X(it.x), Y(it.y), it.maxW * s);
        break;
      }
      case "emblem":
        drawEmblem(g, it.e, X(it.x), Y(it.y), it.r * s, hex(it.c2), hex(it.c1), it.letter);
        break;
      case "roundel":
        g.fillStyle = hex(it.ring);
        g.beginPath();
        g.arc(X(it.x), Y(it.y), it.r * s, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = hex(it.c);
        g.beginPath();
        g.arc(X(it.x), Y(it.y), it.r * s * 0.86, 0, Math.PI * 2);
        g.fill();
        break;
    }
  }
}

/** A picture `wM` × `hM` metres at one scale both ways (px a metre: as many as fit `max`, `ppm` at most). */
export function metresCanvas(wM: number, hM: number, ppm = PPM, max = MAX) {
  const s = Math.min(ppm, max / Math.max(wM, 0.01), max / Math.max(hM, 0.01));
  const W = Math.max(8, Math.round(wM * s));
  const H = Math.max(8, Math.round(hM * s));
  return { s, W, H };
}

// ── the zones' pictures: one per design, zone (its family, size, nose), kind and language — shared ──
const painted = new Map<string, CanvasTexture>();

/** A zone's picture for a livery (null: nothing on it, or no document to paint on). */
export function liveryTexture(l: Livery, zone: string, z: ZoneInfo, pt: boolean, kind = ""): CanvasTexture | null {
  const key = `${JSON.stringify(l)}|${zoneBase(zone)}|${z.w}|${z.h}|${z.nose}|${kind === "van" ? "van" : ""}|${pt}`;
  const had = painted.get(key);
  if (had) return had;
  if (typeof document === "undefined") return null;
  const items = liveryItems(l, zone, z, pt, kind);
  if (!items.length) return null;
  const { s, W, H } = metresCanvas(z.w, z.h);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return null;
  g.clearRect(0, 0, W, H);
  drawItems(g, items, s, H);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  // (on the model's own UVs, as its file's pictures are)
  t.flipY = false;
  t.anisotropy = 8;
  t.userData.shared = true;
  painted.set(key, t);
  return t;
}
