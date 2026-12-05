// Plan 164 phase 2 — one shadow a person. A life person's shadow was a draw a piece that casts: the body, each of
// the shoes' pieces, a hat, a bag — ~12 a person, 257 of a 20-person crowd's 1,452 draws. Here those pieces' triangles
// (their far index: the same points, ~40% of the triangles — a shadow map's texel is centimetres) go into one skinned
// geometry on the person's own skeleton: their places, their bones and weights, nothing else. chars/life.ts draws it on
// the layer only the shadow pass sees (tp/below-cull.ts HIDDEN_LAYER) and the pieces stop casting. The same triangles
// from the sun, in one draw.
import { BufferAttribute, BufferGeometry } from "three";

/** The layer only the shadow pass draws (tp/below-cull.ts HIDDEN_LAYER; its number here too: that file is the
 *  view's, this one loads with the people). */
export const SHADOW_ONLY_LAYER = 2;

export interface ShadowPiece {
  /** its places and skin (position, skinIndex, skinWeight) */
  geometry: BufferGeometry;
  /** the triangles of it that cast (null: every point in turn) */
  index: BufferAttribute | null;
}

/** The pieces' casting triangles as one geometry: only the points they use, places as floats, four bones a point and
 *  their weights as bytes. Null when a piece has no skin. */
export function shadowGeometry(pieces: ShadowPiece[]): BufferGeometry | null {
  let points = 0;
  let corners = 0;
  const maps: Int32Array[] = [];
  for (const p of pieces) {
    const pos = p.geometry.getAttribute("position");
    if (!pos || !p.geometry.getAttribute("skinIndex") || !p.geometry.getAttribute("skinWeight")) return null;
    const map = new Int32Array(pos.count).fill(-1);
    const n = p.index ? p.index.count : pos.count;
    const ia = p.index ? (p.index.array as ArrayLike<number>) : null;
    for (let k = 0; k < n; k++) {
      const v = ia ? ia[k] : k;
      if (map[v] < 0) map[v] = points++;
    }
    corners += n - (n % 3);
    maps.push(map);
  }
  if (!points || !corners) return null;
  const position = new Float32Array(points * 3);
  const skinIndex = new Uint16Array(points * 4);
  const skinWeight = new Uint8Array(points * 4);
  const index = points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  let at = 0;
  for (const [pi, p] of pieces.entries()) {
    const map = maps[pi];
    const pos = p.geometry.getAttribute("position");
    const si = p.geometry.getAttribute("skinIndex");
    const sw = p.geometry.getAttribute("skinWeight");
    for (let v = 0; v < map.length; v++) {
      const o = map[v];
      if (o < 0) continue;
      position[o * 3] = pos.getX(v);
      position[o * 3 + 1] = pos.getY(v);
      position[o * 3 + 2] = pos.getZ(v);
      const w = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
      const sum = w[0] + w[1] + w[2] + w[3] || 1;
      // (to bytes that sum to 255: the rounding's remainder to the heaviest bone)
      let used = 0;
      let top = 0;
      for (let c = 0; c < 4; c++) {
        const b = Math.round((w[c] / sum) * 255);
        skinWeight[o * 4 + c] = b;
        used += b;
        if (w[c] > w[top]) top = c;
      }
      skinWeight[o * 4 + top] = Math.max(0, Math.min(255, skinWeight[o * 4 + top] + 255 - used));
      skinIndex[o * 4] = si.getX(v);
      skinIndex[o * 4 + 1] = si.getY(v);
      skinIndex[o * 4 + 2] = si.getZ(v);
      skinIndex[o * 4 + 3] = si.getW(v);
    }
    const n = p.index ? p.index.count : pos.count;
    const ia = p.index ? (p.index.array as ArrayLike<number>) : null;
    for (let k = 0; k + 2 < n; k += 3) for (let c = 0; c < 3; c++) index[at++] = map[ia ? ia[k + c] : k + c];
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(position, 3));
  g.setAttribute("skinIndex", new BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new BufferAttribute(skinWeight, 4, true));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}
