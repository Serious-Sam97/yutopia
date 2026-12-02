// Plan 142 — long loose hair on chains. The groom (tools/art/life/groom.py) hangs each long hair by its weight from the
// ears' height and writes into its cards' `_groom` attribute which of the style's n chains round the head its lock
// is (R: chain / n, the odd layers' half way between two) and how far down it from where it leaves the head (G, m).
// Here: each chain's rest — the mean of its cards' points by that distance — and, every frame, each chain a rope of
// points held at the head: Verlet, gravity, the weather's wind out under the sky, drawn a little to its hung rest
// (the style), its lengths kept from the root down, out of capsules on the head, the neck, the shoulders, the trunk
// and the upper arms (each no deeper than its rest lies: the groom hung it a shirt's depth over the body, the
// capsules are rough). Each chain point's offset from where the head alone would carry it goes to a small float
// texture, and the hair's shader (life-people.ts groomPiece) moves each card point by its chain's there.
import {
  type Bone,
  type BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  FloatType,
  Matrix3,
  Matrix4,
  NearestFilter,
  Quaternion,
  RGBAFormat,
  type Skeleton,
  Vector3,
} from "three";

/** A chain point every SEG metres down from where the hair leaves the head. */
export const CHAIN_SEG = 0.06;
const MAX_POINTS = 14;

export interface ChainRest {
  /** chains round the head */
  n: number;
  /** points a chain (the texture's width) */
  m: number;
  /** each chain's rest points, bind space (n × m × 3); a chain with fewer than 2 has none drawn on it */
  rest: Float32Array;
  /** how many points each chain has (0: no card hangs on it — the face's side) */
  count: Uint8Array;
  /** guide chains round the body (guideLocks): each held to its neighbours in the ring, not to whatever lies near */
  ring?: boolean;
}

/** How many guide chains a long loose style hangs on (plan 142, the user's 12-01 "few bones"): round the body from the
 *  front left lock, behind, to the front right. */
export const GUIDES = 9;

/** (plan 142, "few bones" — the user's 12-01: a hundred-odd chains, a lock each, fell apart into strands, twisted, flew
 *  out one by one) The hair on a few guide chains round the body, as games hang it on a few bones: each card (its
 *  triangles' joined vertices) placed round the body by where it is 30 cm down (or at its end) — the angle round the
 *  neck, 0 behind — so a lock falling before the shoulder lies among the front's guides and one behind among the
 *  back's; its whole card at one place between two neighbouring guides (`_groom` R = place / K, the shader blends the
 *  two), so it never parts into strands nor twists on its own. Returns K. */
export function guideLocks(geo: BufferGeometry, K = GUIDES): number {
  const g = geo.getAttribute("_groom");
  const pos = geo.getAttribute("position");
  if (!g || !pos || K < 2) return 0;
  const V = g.count;
  const up = new Int32Array(V);
  for (let i = 0; i < V; i++) up[i] = i;
  const root = (i: number): number => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  const ix = geo.getIndex();
  const T = ix ? ix.count : V;
  for (let t = 0; t + 2 < T; t += 3) {
    const v = [ix ? ix.getX(t) : t, ix ? ix.getX(t + 1) : t + 1, ix ? ix.getX(t + 2) : t + 2];
    for (const q of [1, 2]) {
      const ra = root(v[0]),
        rb = root(v[q]);
      if (ra !== rb) up[ra] = rb;
    }
  }
  // the neck's line: the middle of where the hair leaves the head
  let cx = 0,
    cz = 0,
    cn = 0;
  for (let i = 0; i < V; i++) {
    const s = g.getY(i);
    if (s > 0 && s < 0.04) {
      cx += pos.getX(i);
      cz += pos.getZ(i);
      cn++;
    }
  }
  if (!cn) return 0;
  cx /= cn;
  cz /= cn;
  // each card: its point nearest 30 cm down
  const AT = 0.3;
  const best = new Map<number, { d: number; i: number; v: number[] }>();
  for (let i = 0; i < V; i++) {
    const s = g.getY(i);
    if (s <= 0) continue;
    const r = root(i);
    let b = best.get(r);
    if (!b) {
      b = { d: Number.POSITIVE_INFINITY, i, v: [] };
      best.set(r, b);
    }
    b.v.push(i);
    const d = Math.abs(s - AT);
    if (d < b.d) {
      b.d = d;
      b.i = i;
    }
  }
  const cards = [...best.values()].map((b) => ({
    th: Math.atan2(pos.getX(b.i) - cx, -(pos.getZ(b.i) - cz)),
    v: b.v,
  }));
  if (!cards.length) return 0;
  // (the ring from the front left to the front right: its ends where the cards end, a stray or two aside)
  const ths = cards.map((c) => c.th).sort((a, b) => a - b);
  const lo = ths[Math.floor(ths.length * 0.02)],
    hi = ths[Math.min(ths.length - 1, Math.ceil(ths.length * 0.98))];
  const span = hi - lo || 1;
  const out = new Float32Array(V * 4);
  for (let i = 0; i < V; i++) {
    out[i * 4] = 0;
    out[i * 4 + 1] = g.getY(i);
    out[i * 4 + 2] = g.getZ(i);
    out[i * 4 + 3] = g.itemSize > 3 ? g.getW(i) : 1;
  }
  for (const c of cards) {
    const place = Math.min(1, Math.max(0, (c.th - lo) / span)) * (K - 1);
    for (const i of c.v) out[i * 4] = place / K;
  }
  geo.setAttribute("_groom", new Float32BufferAttribute(out, 4));
  return K;
}

/** Each chain's rest from a groom's geometry (bind space, as drawn): its cards' points binned by chain and by how far
 *  down they are, averaged; past the last bin with points a chain ends. */
export function chainRest(geo: BufferGeometry, n: number, ring = false): ChainRest | null {
  const g = geo.getAttribute("_groom");
  const pos = geo.getAttribute("position");
  if (!g || !pos || n < 1) return null;
  let maxS = 0;
  for (let i = 0; i < g.count; i++) maxS = Math.max(maxS, g.getY(i));
  if (maxS <= 0) return null;
  const m = Math.min(MAX_POINTS, Math.ceil(maxS / CHAIN_SEG) + 1);
  const sum = new Float64Array(n * m * 4);
  const cnt = new Float64Array(n * m);
  const add = (k: number, j: number, i: number, s: number, w: number) => {
    if (w <= 0) return;
    const at = (k % n) * m + j;
    sum[at * 4] += pos.getX(i) * w;
    sum[at * 4 + 1] += pos.getY(i) * w;
    sum[at * 4 + 2] += pos.getZ(i) * w;
    sum[at * 4 + 3] += s * w;
    cnt[at] += w;
  };
  for (let i = 0; i < g.count; i++) {
    const c = g.getX(i) * n;
    const s = g.getY(i);
    // (the head's part — s 0 — is the head's alone)
    if (s <= 0) continue;
    const j = Math.min(m - 1, Math.round(s / CHAIN_SEG));
    if (ring) {
      // (a guide: every card by it, as much as it lies on it — the shader's blend)
      const k0 = Math.floor(c + 1e-4);
      const f = Math.min(1, Math.max(0, c - k0));
      add(k0, j, i, s, 1 - f);
      if (k0 + 1 < n) add(k0 + 1, j, i, s, f);
      continue;
    }
    const k = Math.round(c);
    // (only the locks right on a chain: the odd layers' half way between two would blur it)
    if (Math.abs(c - k) > 0.2) continue;
    add(k, j, i, s, 1);
  }
  const rest = new Float32Array(n * m * 3);
  const count = new Uint8Array(n);
  const mean = new Float64Array(m * 4);
  for (let k = 0; k < n; k++) {
    // (the bins with points; one with none before them — a lock that starts lower than where its hair leaves the head
    // — or between them taken from its neighbours: stopped at the first empty one, 15 of the long hair's 110 chains had
    // none, their cards left as combed over the shoulders as the rest fell — the collar)
    const ok: number[] = [];
    for (let j = 0; j < m; j++) {
      const at = k * m + j;
      if (cnt[at] < (ring ? 2 : 3)) continue;
      for (let a = 0; a < 4; a++) mean[j * 4 + a] = sum[at * 4 + a] / cnt[at];
      ok.push(j);
    }
    if (ok.length < 2) {
      count[k] = 0;
      continue;
    }
    const last = ok[ok.length - 1];
    let q = 0;
    for (let j = 0; j <= last; j++) {
      if (ok[q] === j) {
        q++;
        continue;
      }
      // (between ok[q-1] and ok[q]; before the first, on from the first two)
      const a0 = q > 0 ? ok[q - 1] : ok[0],
        a1 = q > 0 ? ok[q] : ok[1];
      const w = (j - a0) / (a1 - a0);
      for (let a = 0; a < 4; a++) mean[j * 4 + a] = mean[a0 * 4 + a] + (mean[a1 * 4 + a] - mean[a0 * 4 + a]) * w;
    }
    count[k] = last + 1;
    // (each bin's mean slid along the chain to its point's own distance down: the first and the last bins are cut
    // at the lock's root and its end, their means a centimetre or two off)
    for (let j = 0; j <= last; j++) {
      const j0 = Math.max(0, j - 1),
        j1 = Math.min(last, j + 1);
      const ds = mean[j1 * 4 + 3] - mean[j0 * 4 + 3] || 1e-6;
      const off = j * CHAIN_SEG - mean[j * 4 + 3];
      for (let a = 0; a < 3; a++)
        rest[(k * m + j) * 3 + a] = mean[j * 4 + a] + ((mean[j1 * 4 + a] - mean[j0 * 4 + a]) / ds) * off;
    }
    // (past its end the last segment carried on: a card a little longer than its chain's mean still has a point)
    for (let j = last + 1; j < m; j++) {
      const at = k * m + j;
      for (let a = 0; a < 3; a++) rest[at * 3 + a] = 2 * rest[(at - 1) * 3 + a] - rest[(at - 2) * 3 + a];
    }
  }
  return { n, m, rest, count, ring };
}

/** The weather's wind on hair (view.ts setWeather): where it blows (x, z: building coords, as the rain's) and how
 *  hard the storm is (0…1). */
export const HAIR_WIND = { x: 1, z: 0, storm: 0 };

// the body's capsules: two ends, each carried by a joint, a radius (m, at height 1)
type Cap = { a: [string, number, number, number]; b: [string, number, number, number]; r: number };
// (offsets from the joints' bind places, in the body's frame: x their left, y up, z ahead)
const CAPS: Cap[] = [
  // the skull (a ball: both ends one point)
  { a: ["head", 0, 0.09, 0.015], b: ["head", 0, 0.09, 0.015], r: 0.098 },
  { a: ["neck", 0, 0, 0], b: ["head", 0, 0.02, 0], r: 0.055 },
  // over the shoulders, the trapezius
  { a: ["chest", 0.15, 0.17, -0.02], b: ["chest", -0.15, 0.17, -0.02], r: 0.06 },
  // the trunk, each side
  { a: ["chest", 0.07, 0.1, 0.0], b: ["spine", 0.07, -0.05, 0.0], r: 0.1 },
  { a: ["chest", -0.07, 0.1, 0.0], b: ["spine", -0.07, -0.05, 0.0], r: 0.1 },
  // the upper arms
  { a: ["shoulderL", 0, 0, 0], b: ["elbowL", 0, 0, 0], r: 0.05 },
  { a: ["shoulderR", 0, 0, 0], b: ["elbowR", 0, 0, 0], r: 0.05 },
];

const G = -9.8;
/** (m) how near a capsule a point's rest may lie to keep its distance from it */
const NEAR = 0.09;
/** (1/s) its swing against the head damped; the air's drag on it */
const SWING_DAMP = 2.5;
const AIR_DRAG = 0.9;
/** (1/s) its swing across the body damped (the user's, 12-01: running and turning, the hair went from side to side,
 *  a flag — real hair across the back hardly swings sideways: it rests on it, its locks rub) */
const SIDE_DAMP = 8;
/** how far a point may swing from where the head carries it, of its distance down (0.6 ≈ 35°); across the body less */
const SWING = 0.6;
const SIDE_SWING = 0.14;
/** (m) how far down the hair is held in its combed shape (over the skull); below it hangs by its weight alone */
const COMBED = 0.16;
/** (m) down to here a lock's cards turn with it less (none at the root): turned whole about a short first segment,
 *  the cards by the nape stood out from the hair, a speckled collar */
const TURN_FROM = 0.2;
/** touching the body, how much of its slide along it a point keeps (the groom's friction: front locks stay over the
 *  chest, the back's rest on it) */
const SLIDE = 0.4;
/** (m) locks this near each other (on average down their length) hold together; up to NB of them */
const NEIGH = 0.07;
const NB = 8;
/** a frame, how much of the way to its neighbours' offset and speed each point is drawn */
const TOGETHER = 0.45;
const TOGETHER_V = 0.65;
/** standing (the head under ~0.8 m/s), how much a step every point is drawn back to its hung rest — eased in over
 *  ~0.7 s after a stop: the user's, 12-01 — a front lock thrown over the shoulder by the running arms stayed there,
 *  folded, its cards out like a rope. Moving, none: it swings by its weight alone */
const SETTLE = 0.03;
/** near, a step's time (s): always the same, a frame's taking as many as fit (≤ 3) */
const STEP_H = 1 / 60;
/** (1/s) standing, its swing against the head damped this much more */
const IDLE_DAMP = 8;
/** (rad) the most a lock's cards turn with it: folded past this, its cards stood out from the hair, a rope */
const MAX_TURN = (55 * Math.PI) / 180;
/** how much of its bend from its rest's a segment is drawn back each step */
const BEND = 0.15;
const BEND_FOLD = 0.6;
const COS_HALF = Math.cos(MAX_TURN / 2);
const SIN_HALF = Math.sin(MAX_TURN / 2);
const _m = new Matrix4();
const _v = new Vector3();
const _w = new Vector3();
const _r3 = new Matrix3();
const _q = new Quaternion();

function segDist(px: number, py: number, pz: number, c: Float32Array, o: number, out: number[]): number {
  // (closest point on a–b to p: into out[0..2], the distance returned)
  const ax = c[o],
    ay = c[o + 1],
    az = c[o + 2];
  const bx = c[o + 3] - ax,
    by = c[o + 4] - ay,
    bz = c[o + 5] - az;
  const l2 = bx * bx + by * by + bz * bz;
  let t = l2 > 1e-12 ? ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  out[0] = ax + bx * t;
  out[1] = ay + by * t;
  out[2] = az + bz * t;
  const dx = px - out[0],
    dy = py - out[1],
    dz = pz - out[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** One person's long hair's chains: built from the groom's rest, bound to their skeleton, stepped each frame. */
export class HairChains {
  readonly n: number;
  readonly m: number;
  private readonly rest: Float32Array;
  private readonly count: Uint8Array;
  /** each chain point's offset (their own space, m) — the hair's shader reads it */
  readonly tex: DataTexture;
  private readonly data: Float32Array;
  private readonly x: Float32Array;
  private readonly p: Float32Array;
  private readonly tgt: Float32Array;
  /** last frame's targets: how the head's carrying each point moves */
  private readonly was: Float32Array;
  /** each point's rest distance down its chain (m) */
  private readonly down: Float32Array;
  private readonly len: Float32Array;
  /** each point's room in each capsule: its radius, or less where its rest lies deeper */
  private reach: Float32Array | null = null;
  private bones: { head: Bone; inv: Matrix4; joints: { bone: Bone; inv: Matrix4 }[] } | null = null;
  private capBind: Float32Array | null = null;
  private readonly capW = new Float32Array(CAPS.length * 6);
  /** each capsule's middle and how near a point must be to it to be tested (squared; this frame, their size in) */
  private readonly capB = new Float32Array(CAPS.length * 4);
  /** each capsule's greatest room over every point (m, at height 1) */
  private readonly capR = new Float32Array(CAPS.length);
  private capJ: number[][] = [];
  /** the first chain with points */
  private readonly first: number;
  /** each chain's neighbours (the locks lying by it: within NEIGH down their length), flat: nb[k*NB .. +NB], -1 none */
  private readonly nb: Int16Array;
  private readonly co: Float32Array;
  private on = false;
  private acc = 0;
  private tick = 0;
  /** 0 moving … 1 standing a while (SETTLE) */
  private calm = 0;
  private t = 0;
  private readonly hit = [0, 0, 0];

  constructor(r: ChainRest) {
    this.n = r.n;
    this.m = r.m;
    this.rest = r.rest;
    this.count = r.count;
    this.first = Math.max(
      0,
      r.count.findIndex((c) => c >= 2),
    );
    const N = r.n * r.m;
    // (the locks lying by each: their points no further than NEIGH from its, on average where both hang)
    this.nb = new Int16Array(r.n * NB).fill(-1);
    for (let k = 0; k < r.n; k++) {
      if (r.count[k] < 2) continue;
      if (r.ring) {
        let q = 0;
        for (const l of [k - 1, k + 1]) if (l >= 0 && l < r.n && r.count[l] >= 2) this.nb[k * NB + q++] = l;
        continue;
      }
      const near: [number, number][] = [];
      for (let l = 0; l < r.n; l++) {
        if (l === k || r.count[l] < 2) continue;
        const top = Math.min(r.count[k], r.count[l]);
        if (top < 3) continue;
        let d = 0;
        for (let j = 2; j < top; j++) {
          const a = (k * r.m + j) * 3,
            b = (l * r.m + j) * 3;
          d += Math.hypot(r.rest[a] - r.rest[b], r.rest[a + 1] - r.rest[b + 1], r.rest[a + 2] - r.rest[b + 2]);
        }
        d /= top - 2;
        if (d < NEIGH) near.push([d, l]);
      }
      near.sort((a, b) => a[0] - b[0]);
      for (let q = 0; q < Math.min(NB, near.length); q++) this.nb[k * NB + q] = near[q][1];
    }
    this.co = new Float32Array(N * 6);
    // (each point three texels: its offset, where the head carries it, its lock's turn)
    this.data = new Float32Array(N * 12);
    this.tex = new DataTexture(this.data, 3 * r.m, r.n, RGBAFormat, FloatType);
    this.tex.magFilter = this.tex.minFilter = NearestFilter;
    this.tex.needsUpdate = true;
    this.x = new Float32Array(N * 3);
    this.p = new Float32Array(N * 3);
    this.tgt = new Float32Array(N * 3);
    this.was = new Float32Array(N * 3);
    this.down = new Float32Array(N);
    this.len = new Float32Array(N);
    for (let k = 0; k < r.n; k++)
      for (let j = 1; j < r.count[k]; j++) {
        const a = (k * r.m + j) * 3;
        const dx = r.rest[a] - r.rest[a - 3],
          dy = r.rest[a + 1] - r.rest[a - 2],
          dz = r.rest[a + 2] - r.rest[a - 1];
        this.len[k * r.m + j] = Math.sqrt(dx * dx + dy * dy + dz * dz);
        this.down[k * r.m + j] = this.down[k * r.m + j - 1] + this.len[k * r.m + j];
      }
    // (probes: a page that set globalThis.__hairChains gets each one made)
    (globalThis as { __hairChains?: HairChains[] }).__hairChains?.push(this);
  }

  /** On their skeleton (the life look's): the head carries the roots; the capsules' joints. */
  bind(skeleton: Skeleton): void {
    const at = (name: string) => {
      const i = skeleton.bones.findIndex((b) => b.name === name);
      return i < 0 ? null : { bone: skeleton.bones[i], inv: skeleton.boneInverses[i] };
    };
    const head = at("head");
    if (!head) return;
    const names = [...new Set(CAPS.flatMap((c) => [c.a[0], c.b[0]]))];
    const joints = names.map(at);
    if (joints.some((j) => !j)) return;
    const J = joints as { bone: Bone; inv: Matrix4 }[];
    this.bones = { head: head.bone, inv: head.inv, joints: J };
    // each capsule's ends in bind space: the joint's bind place and the offset
    this.capBind = new Float32Array(CAPS.length * 6);
    this.capJ = CAPS.map((c) => [names.indexOf(c.a[0]), names.indexOf(c.b[0])]);
    CAPS.forEach((c, ci) => {
      for (const [e, end] of [c.a, c.b].entries()) {
        const j = J[names.indexOf(end[0])];
        _v.setFromMatrixPosition(_m.copy(j.inv).invert());
        this.capBind?.set([_v.x + end[1], _v.y + end[2], _v.z + end[3]], ci * 6 + e * 3);
      }
    });
    // (each point's room round each capsule's bone: one lying near the body at rest keeps at least its rest's distance
    // from it — it lifts off, never sinks in: the capsules are rough, smaller than a broad back, and the shirt came
    // through the hair as the pose pushed the back out; one inside a capsule at rest no deeper than that; one far off
    // kept out of the capsule itself)
    const N = this.n * this.m;
    this.reach = new Float32Array(N * CAPS.length);
    for (let i = 0; i < N; i++)
      for (let c = 0; c < CAPS.length; c++) {
        const d = segDist(this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2], this.capBind, c * 6, this.hit);
        const r = CAPS[c].r;
        this.reach[i * CAPS.length + c] = d < r ? Math.max(0, d - 0.004) : d < r + NEAR ? d - 0.004 : r;
        this.capR[c] = Math.max(this.capR[c], this.reach[i * CAPS.length + c]);
      }
    this.on = false;
  }

  /** Each chain point where the head alone would carry it, this frame (world). */
  private targets(): void {
    const b = this.bones;
    if (!b) return;
    _m.multiplyMatrices(b.head.matrixWorld, b.inv);
    const e = _m.elements;
    const r = this.rest,
      t = this.tgt;
    for (let i = 0; i < this.n * this.m; i++) {
      const x = r[i * 3],
        y = r[i * 3 + 1],
        z = r[i * 3 + 2];
      t[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      t[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      t[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
  }

  private capsules(): void {
    const b = this.bones,
      cb = this.capBind;
    if (!b || !cb) return;
    for (let c = 0; c < CAPS.length; c++)
      for (let e = 0; e < 2; e++) {
        const j = b.joints[this.capJ[c][e]];
        _m.multiplyMatrices(j.bone.matrixWorld, j.inv);
        _v.fromArray(cb, c * 6 + e * 3).applyMatrix4(_m);
        this.capW[c * 6 + e * 3] = _v.x;
        this.capW[c * 6 + e * 3 + 1] = _v.y;
        this.capW[c * 6 + e * 3 + 2] = _v.z;
      }
  }

  /** (each capsule's middle, and the reach a point must be within to be tested at all — most points are far from most
   *  capsules: the arms', the trunk's) */
  private bounds(sc: number): void {
    const w = this.capW,
      B = this.capB;
    for (let c = 0; c < CAPS.length; c++) {
      const o = c * 6;
      const hx = (w[o + 3] - w[o]) / 2,
        hy = (w[o + 4] - w[o + 1]) / 2,
        hz = (w[o + 5] - w[o + 2]) / 2;
      B[c * 4] = w[o] + hx;
      B[c * 4 + 1] = w[o + 1] + hy;
      B[c * 4 + 2] = w[o + 2] + hz;
      const r = Math.sqrt(hx * hx + hy * hy + hz * hz) + this.capR[c] * sc;
      B[c * 4 + 3] = r * r;
    }
  }

  /** A frame (after the pose): `still` holds them as the head carries them (off screen, reduced motion); `out` under
   *  the sky (the wind); `root` their root (its world matrix: their own space, their size). */
  step(dt: number, still: boolean, out: boolean, root: { matrixWorld: Matrix4 }, every = 1): void {
    if (!this.bones || !this.reach) return;
    // (further off, stepped every `every` frames with their time together, one step: a hundred and more locks a head
    // cost ~0.15 ms; their last offsets kept between, carried by the head)
    this.acc += dt;
    if (!still && this.on && every > 1 && ++this.tick % every !== 0) return;
    // (near, in fixed steps of STEP_H: stepped by each frame's own time, a frame of 10 ms after one of 20 read the
    // head's move as a change of speed — standing still, the user's 12-01, it never stopped moving; a frame short of a
    // step leaves the last offsets, carried by the head)
    const fixed = every <= 1 && this.on && !still;
    if (fixed && this.acc < STEP_H) return;
    const span = this.acc;
    let steps = 1;
    if (fixed) {
      steps = Math.min(3, Math.floor(this.acc / STEP_H));
      dt = steps * STEP_H;
      this.acc = steps === 3 ? 0 : this.acc - dt;
    } else {
      dt = this.acc;
      this.acc = 0;
    }
    this.was.set(this.tgt);
    this.targets();
    const n = this.n,
      m = this.m,
      x = this.x,
      p = this.p,
      t = this.tgt;
    // (their size: a taller person's chains longer, their capsules wider)
    _r3.setFromMatrix4(root.matrixWorld);
    const sc = Math.cbrt(Math.abs(_r3.determinant())) || 1;
    // (far from the last frame — a teleport, a first step, a long stall: started over where the head carries them)
    // (by a chain that has points: an empty one — the face's side — is never stepped, its root left where it started)
    const r0 = this.first * m * 3;
    const jump =
      this.on && (span > 0.25 || Math.hypot(x[r0] - t[r0], x[r0 + 1] - t[r0 + 1], x[r0 + 2] - t[r0 + 2]) > 0.6);
    if (still || !this.on || jump || dt <= 0) {
      x.set(t);
      p.set(t);
      this.was.set(t);
      this.on = !still && dt > 0;
      if (still) {
        this.data.fill(0);
        this.tex.needsUpdate = true;
        return;
      }
    }
    this.capsules();
    this.t += dt;
    {
      const r1 = this.first * m * 3;
      const v = Math.hypot(t[r1] - this.was[r1], t[r1 + 1] - this.was[r1 + 1], t[r1 + 2] - this.was[r1 + 2]) / dt;
      const want = Math.min(1, Math.max(0, 1 - v / 0.8));
      this.calm += (want - this.calm) * Math.min(1, dt * (want > this.calm ? 1.5 : 10));
    }
    // (upright only: the hung rest is how it falls standing — leant back or lying, it falls by its weight)
    const ru = root.matrixWorld.elements;
    const up = Math.max(0, ru[5] / (Math.hypot(ru[4], ru[5], ru[6]) || 1));
    const settle = SETTLE * this.calm * up ** 4;
    const sub = fixed ? steps : every > 1 ? 1 : Math.min(3, Math.max(1, Math.ceil(dt * 60)));
    const h = fixed ? STEP_H : Math.min(dt, 0.05) / sub;
    const h2 = h * h;
    // (the wind: its own strength in a storm, gusting, each chain a little out of step)
    const wk = out ? 0.5 + 3.5 * HAIR_WIND.storm : 0;
    const hit = this.hit;
    const C = CAPS.length;
    const capW = this.capW;
    this.bounds(sc);
    const capB = this.capB;
    const reach = this.reach;
    // (damped mostly as it moves against the head — its own swing — and only a little by the air: by the air alone, a
    // sprint's 6 m/s streamed it out level behind, and a turn round flung it out at the head's height)
    // (standing, its swing damped hard: the user's, 12-01 — standing in the office, it never stopped moving)
    const rel = 1 - Math.min(0.9, (SWING_DAMP + IDLE_DAMP * this.calm) * h);
    const relS = 1 - Math.min(0.9, SIDE_DAMP * h);
    const air = Math.min(0.5, AIR_DRAG * h);
    // (across the body: the root's own x)
    const re = root.matrixWorld.elements;
    const sl = 1 / (Math.hypot(re[0], re[1], re[2]) || 1);
    const sx = re[0] * sl,
      sy = re[1] * sl,
      sz = re[2] * sl;
    const was = this.was;
    for (let k = 0; k < n; k++) {
      const cnt = this.count[k];
      if (cnt < 2) continue;
      const gust = wk * (0.65 + 0.35 * Math.sin(this.t * 1.9 + k * 0.7) + 0.2 * Math.sin(this.t * 5.3 + k * 1.3));
      const ax = HAIR_WIND.x * gust,
        az = HAIR_WIND.z * gust;
      const b0 = k * m;
      for (let s = 0; s < sub; s++) {
        // the root where the head holds it
        x[b0 * 3] = p[b0 * 3] = t[b0 * 3];
        x[b0 * 3 + 1] = p[b0 * 3 + 1] = t[b0 * 3 + 1];
        x[b0 * 3 + 2] = p[b0 * 3 + 2] = t[b0 * 3 + 2];
        for (let j = 1; j < cnt; j++) {
          const i = (b0 + j) * 3;
          // (drawn to its hung rest only where it's combed over the skull; below, by its weight alone — the rest pulled
          // it along with the head and the trunk, a shell that rode the body, never bounced, never fell off the back)
          const f = Math.max(0, 1 - this.down[b0 + j] / COMBED);
          const ks = 0.004 + 0.5 * f * f + settle;
          // (its swing against the head: along the body damped by SWING_DAMP, across it by SIDE_DAMP)
          const tx = (t[i] - was[i]) / sub,
            ty = (t[i + 1] - was[i + 1]) / sub,
            tz = (t[i + 2] - was[i + 2]) / sub;
          const vx = x[i] - p[i],
            vy = x[i + 1] - p[i + 1],
            vz = x[i + 2] - p[i + 2];
          const rx = vx - tx,
            ry = vy - ty,
            rz = vz - tz;
          const across = (rx * sx + ry * sy + rz * sz) * (relS - rel);
          p[i] = x[i];
          p[i + 1] = x[i + 1];
          p[i + 2] = x[i + 2];
          x[i] += tx + rx * rel + sx * across - vx * air + ax * h2;
          x[i + 1] += ty + ry * rel + sy * across - vy * air + G * h2;
          x[i + 2] += tz + rz * rel + sz * across - vz * air + az * h2;
          x[i] += (t[i] - x[i]) * ks;
          x[i + 1] += (t[i + 1] - x[i + 1]) * ks;
          x[i + 2] += (t[i + 2] - x[i + 2]) * ks;
          // (no further from where the head carries it than a swing of about 35° — before its lengths, which then hold:
          // after them, it bent the ends back on themselves, hooks)
          {
            const lim = SWING * this.down[b0 + j] * sc;
            const ox = x[i] - t[i],
              oy = x[i + 1] - t[i + 1],
              oz = x[i + 2] - t[i + 2];
            const od = Math.sqrt(ox * ox + oy * oy + oz * oz);
            if (od > lim) {
              const kk = lim / od;
              x[i] = t[i] + ox * kk;
              x[i + 1] = t[i + 1] + oy * kk;
              x[i + 2] = t[i + 2] + oz * kk;
            }
            // (across the body, less)
            const ls = SIDE_SWING * this.down[b0 + j] * sc;
            const os = (x[i] - t[i]) * sx + (x[i + 1] - t[i + 1]) * sy + (x[i + 2] - t[i + 2]) * sz;
            if (Math.abs(os) > ls) {
              const cut = os - Math.sign(os) * ls;
              x[i] -= sx * cut;
              x[i + 1] -= sy * cut;
              x[i + 2] -= sz * cut;
            }
          }
        }
        // its lengths, from the root down
        for (let j = 1; j < cnt; j++) {
          const i = (b0 + j) * 3;
          // (bent as its rest bends there: each segment drawn to keep its turn from the one before — a lock bends, it
          // doesn't fold: pushed off the shoulder's capsules point by point, a lock lying over the shoulder zigzagged)
          if (j >= 2) {
            // (the turn taking the segment before's rest way a onto its way now b, on this segment's rest way v:
            // v·c + w×v + w (w·v) / (1 + c), w = a×b, c = a·b)
            let ax = t[i - 3] - t[i - 6],
              ay = t[i - 2] - t[i - 5],
              az = t[i - 1] - t[i - 4];
            let bx = x[i - 3] - x[i - 6],
              by = x[i - 2] - x[i - 5],
              bz = x[i - 1] - x[i - 4];
            const la = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1),
              lb = 1 / (Math.sqrt(bx * bx + by * by + bz * bz) || 1);
            ax *= la;
            ay *= la;
            az *= la;
            bx *= lb;
            by *= lb;
            bz *= lb;
            const c = ax * bx + ay * by + az * bz;
            if (c > -0.95) {
              const wx = ay * bz - az * by,
                wy = az * bx - ax * bz,
                wz = ax * by - ay * bx;
              const vx = t[i] - t[i - 3],
                vy = t[i + 1] - t[i - 2],
                vz = t[i + 2] - t[i - 1];
              const k = (wx * vx + wy * vy + wz * vz) / (1 + c);
              const ux = vx * c + (wy * vz - wz * vy) + wx * k,
                uy = vy * c + (wz * vx - wx * vz) + wy * k,
                uz = vz * c + (wx * vy - wy * vx) + wz * k;
              // (soft for a bend, firm past ~23° from it — a fold: firm all along, the lock a rod that rode the head)
              const ex = x[i - 3] + ux - x[i],
                ey = x[i - 2] + uy - x[i + 1],
                ez = x[i - 1] + uz - x[i + 2];
              const dev = Math.sqrt((ex * ex + ey * ey + ez * ez) / (vx * vx + vy * vy + vz * vz || 1));
              const kb = BEND + BEND_FOLD * Math.min(1, Math.max(0, (dev - 0.4) / 0.6));
              x[i] += ex * kb;
              x[i + 1] += ey * kb;
              x[i + 2] += ez * kb;
            }
          }
          const L = this.len[b0 + j] * sc;
          const dx = x[i] - x[i - 3],
            dy = x[i + 1] - x[i - 2],
            dz = x[i + 2] - x[i - 1];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
          const kk = L / d;
          x[i] = x[i - 3] + dx * kk;
          x[i + 1] = x[i - 2] + dy * kk;
          x[i + 2] = x[i - 1] + dz * kk;
          // out of the body
          for (let c = 0; c < C; c++) {
            const R = reach[(b0 + j) * C + c] * sc;
            if (R <= 0) continue;
            const qx = x[i] - capB[c * 4],
              qy = x[i + 1] - capB[c * 4 + 1],
              qz = x[i + 2] - capB[c * 4 + 2];
            if (qx * qx + qy * qy + qz * qz > capB[c * 4 + 3]) continue;
            const dd = segDist(x[i], x[i + 1], x[i + 2], capW, c * 6, hit);
            if (dd >= R || dd < 1e-6) continue;
            const kp = R / dd;
            x[i] = hit[0] + (x[i] - hit[0]) * kp;
            x[i + 1] = hit[1] + (x[i + 1] - hit[1]) * kp;
            x[i + 2] = hit[2] + (x[i + 2] - hit[2]) * kp;
            // (friction: touching, it keeps only some of its slide against the body)
            for (let a = 0; a < 3; a++) {
              const vb = (t[i + a] - was[i + a]) / sub;
              p[i + a] = x[i + a] - vb - (x[i + a] - p[i + a] - vb) * SLIDE;
            }
          }
        }
      }
    }
    // (held together: each point's offset and its speed drawn toward its neighbouring locks' there — hair on hair: alone,
    // a hundred locks each swung their own way and fanned out over the shoulders, a frizzed collar)
    const co = this.co;
    for (let k = 0; k < n; k++) {
      const cnt = this.count[k];
      for (let j = 1; j < cnt; j++) {
        let k2 = 0;
        let ox = 0,
          oy = 0,
          oz = 0,
          vx = 0,
          vy = 0,
          vz = 0;
        for (let q = 0; q < NB; q++) {
          const l = this.nb[k * NB + q];
          if (l < 0) break;
          if (this.count[l] <= j) continue;
          const i = (l * m + j) * 3;
          ox += x[i] - t[i];
          oy += x[i + 1] - t[i + 1];
          oz += x[i + 2] - t[i + 2];
          vx += x[i] - p[i];
          vy += x[i + 1] - p[i + 1];
          vz += x[i + 2] - p[i + 2];
          k2++;
        }
        const o = (k * m + j) * 6;
        const i = (k * m + j) * 3;
        if (!k2) {
          co[o] = Number.NaN;
          continue;
        }
        co[o] = ox / k2 - (x[i] - t[i]);
        co[o + 1] = oy / k2 - (x[i + 1] - t[i + 1]);
        co[o + 2] = oz / k2 - (x[i + 2] - t[i + 2]);
        co[o + 3] = vx / k2 - (x[i] - p[i]);
        co[o + 4] = vy / k2 - (x[i + 1] - p[i + 1]);
        co[o + 5] = vz / k2 - (x[i + 2] - p[i + 2]);
      }
    }
    for (let k = 0; k < n; k++) {
      const cnt = this.count[k];
      for (let j = 1; j < cnt; j++) {
        const o = (k * m + j) * 6;
        if (Number.isNaN(co[o])) continue;
        const i = (k * m + j) * 3;
        for (let a = 0; a < 3; a++) {
          const v = x[i + a] - p[i + a] + co[o + 3 + a] * TOGETHER_V;
          x[i + a] += co[o + a] * TOGETHER;
          p[i + a] = x[i + a] - v;
        }
      }
    }
    // each point, into their own space: its offset from where the head carries it, that place, and how its lock turned
    // there (from its rest's way to its way now) — the shader turns each card point about it: a lock that lay over the
    // shoulder's top, fallen off it, hangs down whole, not its cards still flat across the air (the user's video)
    _m.copy(root.matrixWorld).invert();
    const e = _m.elements;
    const D = this.data;
    const W = 3 * m;
    for (let k = 0; k < n; k++) {
      const cnt = this.count[k];
      for (let j = 0; j < m; j++) {
        const o = (k * W + 3 * j) * 4;
        if (j >= cnt || cnt < 2) {
          // (past its end: the last point's carried on — the cards past it go on straight from it)
          const l = cnt >= 2 ? (k * W + 3 * (cnt - 1)) * 4 : -1;
          for (let a = 0; a < 12; a++) D[o + a] = l >= 0 ? D[l + a] : a === 11 ? 1 : 0;
          continue;
        }
        const i = (k * m + j) * 3;
        _w.set(x[i] - t[i], x[i + 1] - t[i + 1], x[i + 2] - t[i + 2]);
        D[o] = e[0] * _w.x + e[4] * _w.y + e[8] * _w.z;
        D[o + 1] = e[1] * _w.x + e[5] * _w.y + e[9] * _w.z;
        D[o + 2] = e[2] * _w.x + e[6] * _w.y + e[10] * _w.z;
        D[o + 4] = e[0] * t[i] + e[4] * t[i + 1] + e[8] * t[i + 2] + e[12];
        D[o + 5] = e[1] * t[i] + e[5] * t[i + 1] + e[9] * t[i + 2] + e[13];
        D[o + 6] = e[2] * t[i] + e[6] * t[i + 1] + e[10] * t[i + 2] + e[14];
        // (its turn: its two segments' — before and after it — half each; at the ends, its one; in their own space: the
        // ways turned by the root's inverse first)
        const s0 = j === 0 ? 0 : j - 1,
          s1 = j === cnt - 1 ? j - 1 : j;
        let qx = 0,
          qy = 0,
          qz = 0,
          qw = 0;
        for (let sg = s0; sg <= s1; sg++) {
          const ia = (k * m + sg) * 3,
            ib = ia + 3;
          const tx = t[ib] - t[ia],
            ty = t[ib + 1] - t[ia + 1],
            tz = t[ib + 2] - t[ia + 2];
          const xx = x[ib] - x[ia],
            xy = x[ib + 1] - x[ia + 1],
            xz = x[ib + 2] - x[ia + 2];
          let ax = e[0] * tx + e[4] * ty + e[8] * tz,
            ay = e[1] * tx + e[5] * ty + e[9] * tz,
            az = e[2] * tx + e[6] * ty + e[10] * tz;
          let bx = e[0] * xx + e[4] * xy + e[8] * xz,
            by = e[1] * xx + e[5] * xy + e[9] * xz,
            bz = e[2] * xx + e[6] * xy + e[10] * xz;
          const la = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1),
            lb = 1 / (Math.sqrt(bx * bx + by * by + bz * bz) || 1);
          ax *= la;
          ay *= la;
          az *= la;
          bx *= lb;
          by *= lb;
          bz *= lb;
          // (a→b: (a×b, 1 + a·b), normalised below)
          let w = 1 + ax * bx + ay * by + az * bz,
            cx = ay * bz - az * by,
            cy = az * bx - ax * bz,
            cz = ax * by - ay * bx;
          const l = Math.sqrt(cx * cx + cy * cy + cz * cz + w * w);
          if (l < 1e-6) {
            w = 1;
            cx = cy = cz = 0;
          } else {
            w /= l;
            cx /= l;
            cy /= l;
            cz /= l;
          }
          qx += cx;
          qy += cy;
          qz += cz;
          qw += w;
        }
        // (near the root, less of it)
        const tw = Math.min(1, this.down[k * m + j] / TURN_FROM);
        const ql0 = 1 / (Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1);
        qx *= ql0 * tw;
        qy *= ql0 * tw;
        qz *= ql0 * tw;
        qw = qw * ql0 * tw + (1 - tw);
        const ql = (qw < 0 ? -1 : 1) / (Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1);
        _q.set(qx * ql, qy * ql, qz * ql, qw * ql);
        // (no more than MAX_TURN)
        if (_q.w < COS_HALF) {
          const ss = SIN_HALF / (Math.sqrt(_q.x * _q.x + _q.y * _q.y + _q.z * _q.z) || 1);
          _q.set(_q.x * ss, _q.y * ss, _q.z * ss, COS_HALF);
        }
        D[o + 8] = _q.x;
        D[o + 9] = _q.y;
        D[o + 10] = _q.z;
        D[o + 11] = _q.w;
      }
    }
    this.tex.needsUpdate = true;
  }

  /** (tests) a chain point's place now, world */
  at(k: number, j: number, out: Vector3): Vector3 {
    const i = (k * this.m + j) * 3;
    return out.set(this.x[i], this.x[i + 1], this.x[i + 2]);
  }

  /** (tests) how many points chain k has */
  points(k: number): number {
    return this.count[k];
  }

  dispose(): void {
    this.tex.dispose();
  }
}
