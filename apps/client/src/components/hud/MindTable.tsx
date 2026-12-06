"use client";

import type { CaseView } from "@yutopia/shared/cases";
import s from "./mind.module.css";

// (plan 172 phase 6, F11a) The Tracking Room's map table — only while its detective stands in that room (the server
// sends `table` then): the scene, the trail's stretches as they were found, a ruler from the last along its bearing,
// and the places the board names where they lie. Where the ruler passes is where to look.

const W = 560;
const H = 380;

export function MindTable({ v, L, pt }: { v: CaseView; L: 0 | 1; pt: boolean }) {
  const places = v.table ?? [];
  const trail = v.clues
    .filter((c) => c.found && c.trail !== undefined)
    .sort((a, b) => (a.trail ?? 0) - (b.trail ?? 0))
    .map((c) => ({ x: c.x, y: c.y }));
  const pts = [{ x: v.scene.x, y: v.scene.y }, ...trail];
  const all = [...pts, ...places];
  const x0 = Math.min(...all.map((p) => p.x));
  const x1 = Math.max(...all.map((p) => p.x));
  const y0 = Math.min(...all.map((p) => p.y));
  const y1 = Math.max(...all.map((p) => p.y));
  const k = Math.min((W - 90) / Math.max(40, x1 - x0), (H - 70) / Math.max(40, y1 - y0));
  const X = (x: number) => 45 + (x - x0) * k + (W - 90 - (x1 - x0) * k) / 2;
  const Y = (y: number) => 35 + (y - y0) * k + (H - 70 - (y1 - y0) * k) / 2;
  // the ruler: from the last found stretch, along the way the trail has run (the scene to it)
  const a = pts[0];
  const b = pts[pts.length - 1];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const far = Math.hypot(x1 - x0, y1 - y0) * 1.2;
  const ruler =
    pts.length > 1 && len > 1 ? { x: b.x + ((b.x - a.x) / len) * far, y: b.y + ((b.y - a.y) / len) * far } : null;
  // how far each place lies off the ruler (m): the nearest is where it points
  const off = (p: { x: number; y: number }) => {
    if (!ruler) return null;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const t = (p.x - b.x) * ux + (p.y - b.y) * uy;
    return t < 0 ? null : Math.abs((p.x - b.x) * -uy + (p.y - b.y) * ux);
  };
  return (
    <div className={s.body} data-mind-table={places.length}>
      <div className={s.col} style={{ flex: 1 }}>
        <div className={s.lane}>{pt ? "A mesa do mapa" : "The map table"}</div>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", background: "#e9e2cf", borderRadius: 4 }}>
          <title>{pt ? "Mapa do rastro" : "Trail map"}</title>
          {Array.from({ length: 9 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: grid lines are only a count
            <path key={i} d={`M${(W / 8) * i} 0V${H}M0 ${(H / 8) * i}H${W}`} stroke="#cfc6ae" strokeWidth="0.6" />
          ))}
          {ruler && (
            <path
              d={`M${X(b.x)} ${Y(b.y)}L${X(ruler.x)} ${Y(ruler.y)}`}
              stroke="#b8322a"
              strokeWidth="1.4"
              strokeDasharray="7 5"
              data-mind-ruler=""
            />
          )}
          {pts.length > 1 && (
            <path
              d={pts.map((p, i) => `${i ? "L" : "M"}${X(p.x)} ${Y(p.y)}`).join("")}
              fill="none"
              stroke="#3a2a1a"
              strokeWidth="2"
            />
          )}
          {pts.map((p, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the trail's own order
            <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={i ? 3.5 : 6} fill={i ? "#3a2a1a" : "#f2c31b"} stroke="#3a2a1a" />
          ))}
          <text x={X(a.x) + 9} y={Y(a.y) + 4} fontSize="11" fill="#3a2a1a">
            {pt ? "a cena" : "the scene"}
          </text>
          {places.map((p) => {
            const o = off(p);
            return (
              <g key={p.id} data-mind-place={p.id}>
                <rect x={X(p.x) - 5} y={Y(p.y) - 5} width="10" height="10" fill="#5a3a24" />
                <text x={X(p.x) + 8} y={Y(p.y) + 4} fontSize="11" fill="#3a2a1a">
                  {p.name[L]}
                  {o !== null ? ` · ${Math.round(o)} m ${pt ? "da régua" : "off the ruler"}` : ""}
                </text>
              </g>
            );
          })}
          <text x={W - 16} y={18} fontSize="12" fill="#3a2a1a" textAnchor="end">
            N ↑
          </text>
        </svg>
        <div className={s.note} style={{ fontSize: 11 }}>
          {trail.length
            ? pt
              ? "O rastro como você o achou; a régua segue o rumo dele a partir do último trecho. Onde ela passa é onde procurar."
              : "The trail as you found it; the ruler runs on along its bearing from the last stretch. Where it passes is where to look."
            : pt
              ? "Nada do rastro achado ainda: ache-o na cena e siga-o para além da fita."
              : "Nothing of the trail found yet: find it at the scene and follow it past the tape."}
        </div>
      </div>
    </div>
  );
}
