// Plan 165 (docs/plan/165-behind-the-buildings.md) — the horizon: what the town's buildings hide from an eye.
//
// A town of boxes standing on the ground, seen from above, is a plan: a box hides whatever is past it and under the
// line from the eye over its far top edge. So the round is split into directions (N wedges of the eye's bearing);
// each keeps the few masses a ray that way crosses — how far out the ray leaves each, and the slope of the line over
// its far top edge. A thing is hidden when in EVERY direction its box spans some mass stands nearer than it and
// higher than its top. No picture of the scene, nothing read back from the GPU, nothing a frame late; and when it
// isn't sure, it says "seen".
//
// The glass (F2 a): a storey whose real inside is drawn is seen through — in by an opening, out by another. A mass
// stays open, in a direction, to the slopes that pass an opening of a wall facing the eye AND one of a wall facing
// away; a thing whose own slopes miss that band is hidden all the same (a camera over a window's head sees its
// floor through it, not the far land).
//
// What's assumed of a mass: opaque walls round all of its rectangle up to `top`, and solid ground under it (no line
// of sight passes under a building). No three here but a box's shape.

/** What a building hides with: its masses and its openings, in its own (the Grounds') coordinates. */
export interface Occluder {
  /** five numbers a mass: x0, z0, x1, z1 (its rectangle in plan) and the height its walls reach */
  masses: number[];
  /** nine numbers an opening: ax, az, bx, bz (its ends in plan), y0, y1 (its foot and head), nx, nz (the way its
   *  wall faces, out of the building), and which storey it's of */
  holes: number[];
}

const N = 1024;
const K = 4;
const TAU = Math.PI * 2;
const STEP = TAU / N;
const COS_STEP = Math.cos(STEP);
/** A mass is laid this much smaller than it is (its walls stand a little inside its rectangle). */
const SHRINK = 0.06;
/** A thing must be this far past a mass's far side. */
const PAST = 0.02;
const COS = new Float64Array(N);
const SIN = new Float64Array(N);
for (let i = 0; i < N; i++) {
  COS[i] = Math.cos(i * STEP);
  SIN[i] = Math.sin(i * STEP);
}
const wrap = (i: number) => ((i % N) + N) % N;
/** a − b, the short way round */
const turn = (a: number, b: number) => {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
};

export class Horizon {
  static readonly N = N;
  private ex = 0;
  private ey = 0;
  private ez = 0;
  /** how many masses each direction keeps, and each one's: how far out the ray leaves it, the slope over its far top
   *  edge, and the slopes it's open to (lo > hi: solid) */
  private readonly n = new Uint8Array(N);
  private readonly far = new Float64Array(N * K);
  private readonly slope = new Float64Array(N * K);
  private readonly lo = new Float64Array(N * K);
  private readonly hi = new Float64Array(N * K);
  /** a building's openings, a direction each: the slopes that pass one facing the eye, and one facing away */
  private readonly inLo = new Float64Array(N).fill(Number.POSITIVE_INFINITY);
  private readonly inHi = new Float64Array(N).fill(Number.NEGATIVE_INFINITY);
  private readonly outLo = new Float64Array(N).fill(Number.POSITIVE_INFINITY);
  private readonly outHi = new Float64Array(N).fill(Number.NEGATIVE_INFINITY);
  private readonly touched = new Int32Array(N);
  private readonly mark = new Uint8Array(N);
  private nTouched = 0;
  /** the masses laid since `begin`, the nearest far side of them and the highest slope: a thing nearer or higher
   *  than all of them isn't looked at */
  laid = 0;
  private nearest = Number.POSITIVE_INFINITY;
  private highest = Number.NEGATIVE_INFINITY;
  private readonly ca = new Float64Array(4);
  private readonly cd = new Float64Array(4);

  /** A new frame's eye (the world's): nothing hides yet. */
  begin(ex: number, ey: number, ez: number) {
    this.ex = ex;
    this.ey = ey;
    this.ez = ez;
    if (this.laid) this.n.fill(0);
    this.laid = 0;
    this.nearest = Number.POSITIVE_INFINITY;
    this.highest = Number.NEGATIVE_INFINITY;
  }

  /** A building that's drawn, standing at (dx, dy, dz) of the world; `open`: its storeys seen through now, a bit
   *  each (their real insides drawn: no room stands behind their openings). */
  add(o: Occluder, dx: number, dy: number, dz: number, open = 0) {
    const { ex, ey, ez } = this;
    if (open) this.holes(o.holes, dx - ex, dy - ey, dz - ez, open);
    const M = o.masses;
    for (let m = 0; m + 4 < M.length; m += 5) {
      const x0 = M[m] + dx - ex + SHRINK;
      const z0 = M[m + 1] + dz - ez + SHRINK;
      const x1 = M[m + 2] + dx - ex - SHRINK;
      const z1 = M[m + 3] + dz - ez - SHRINK;
      const top = M[m + 4] + dy - ey - SHRINK;
      if (x1 <= x0 || z1 <= z0) continue;
      // (the eye in it, or at its wall: it hides nothing — its own inside is what's seen)
      if (x0 < 0.5 && x1 > -0.5 && z0 < 0.5 && z1 > -0.5) continue;
      this.mass(x0, z0, x1, z1, top);
    }
    // (the openings' slopes were this building's)
    for (let t = 0; t < this.nTouched; t++) {
      const k = this.touched[t];
      this.inLo[k] = this.outLo[k] = Number.POSITIVE_INFINITY;
      this.inHi[k] = this.outHi[k] = Number.NEGATIVE_INFINITY;
      this.mark[k] = 0;
    }
    this.nTouched = 0;
  }

  /** The openings of the storeys seen through, by direction: the slopes a line through each can have. */
  private holes(H: number[], dx: number, dy: number, dz: number, open: number) {
    for (let h = 0; h + 8 < H.length; h += 9) {
      if (!((open >> H[h + 8]) & 1)) continue;
      const ax = H[h] + dx;
      const az = H[h + 1] + dz;
      const bx = H[h + 2] + dx;
      const bz = H[h + 3] + dz;
      const yb = H[h + 4] + dy;
      const yt = H[h + 5] + dy;
      // (the nearest and the farthest of it from the eye, in plan)
      const ux = bx - ax;
      const uz = bz - az;
      const len2 = ux * ux + uz * uz;
      const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * ux + az * uz) / len2)) : 0;
      const dMin = Math.hypot(ax + ux * t, az + uz * t);
      const dMax = Math.max(Math.hypot(ax, az), Math.hypot(bx, bz));
      let sLo = Number.NEGATIVE_INFINITY;
      let sHi = Number.POSITIVE_INFINITY;
      if (dMin > 0.05) {
        sLo = Math.min(yb / dMin, yb / dMax);
        sHi = Math.max(yt / dMin, yt / dMax);
      }
      // (its wall faces the eye: a way in; away from it: a way out)
      const front = H[h + 6] * -ax + H[h + 7] * -az > 0;
      const lo = front ? this.inLo : this.outLo;
      const hi = front ? this.inHi : this.outHi;
      let i0: number;
      let i1: number;
      if (dMin <= 0.05) {
        // (the eye at it: every direction)
        i0 = 0;
        i1 = N - 1;
      } else {
        const a = Math.atan2(az, ax);
        const d = turn(Math.atan2(bz, bx), a);
        // (a direction more each side: its jambs, the walls' own thickness)
        i0 = Math.floor((a + Math.min(0, d)) / STEP) - 1;
        i1 = Math.floor((a + Math.max(0, d)) / STEP) + 1;
      }
      for (let i = i0; i <= i1; i++) {
        const k = wrap(i);
        if (!this.mark[k]) {
          this.mark[k] = 1;
          this.touched[this.nTouched++] = k;
        }
        if (sLo < lo[k]) lo[k] = sLo;
        if (sHi > hi[k]) hi[k] = sHi;
      }
    }
  }

  /** A mass (about the eye): laid into the directions it fills. */
  private mass(x0: number, z0: number, x1: number, z1: number, top: number) {
    const ca = this.ca;
    const cd = this.cd;
    // its corners' bearings, about the first's; how far each is
    let ref = 0;
    let lo = 0;
    let hi = 0;
    for (let c = 0; c < 4; c++) {
      const x = c === 0 || c === 3 ? x0 : x1;
      const z = c < 2 ? z0 : z1;
      const a = Math.atan2(z, x);
      if (c === 0) ref = a;
      const d = turn(a, ref);
      ca[c] = ref + d;
      cd[c] = Math.hypot(x, z);
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    if (hi - lo >= Math.PI) return;
    // the directions wholly inside its arc: from boundary jA to boundary jB
    const jA = Math.ceil((ref + lo) / STEP + 1e-7);
    const jB = Math.floor((ref + hi) / STEP - 1e-7);
    if (jB <= jA) return;
    let prev = this.leaves(x0, z0, x1, z1, wrap(jA));
    for (let i = jA; i < jB; i++) {
      const next = this.leaves(x0, z0, x1, z1, wrap(i + 1));
      if (prev > 0 && next > 0) {
        // (the farthest the ray leaves it in this wedge: at its edges, or at a far corner in it; the nearest: at
        // its edges, less the bow of a wall across it)
        let far = prev > next ? prev : next;
        for (let c = 0; c < 4; c++) if (Math.floor(ca[c] / STEP) === i && cd[c] > far) far = cd[c];
        const near = (prev < next ? prev : next) * COS_STEP;
        // (an eye under its top: the line over its far edge; over it: the steepest line down past it)
        this.put(wrap(i), far, top >= 0 ? top / far : top / near);
      }
      prev = next;
    }
    this.laid++;
  }

  /** How far out a ray along boundary `j` leaves the rectangle (0: it misses it). */
  private leaves(x0: number, z0: number, x1: number, z1: number, j: number): number {
    const c = COS[j];
    const s = SIN[j];
    let tn = 0;
    let tf = Number.POSITIVE_INFINITY;
    if (Math.abs(c) < 1e-12) {
      if (x0 > 0 || x1 < 0) return 0;
    } else {
      const a = x0 / c;
      const b = x1 / c;
      tn = Math.max(tn, Math.min(a, b));
      tf = Math.min(tf, Math.max(a, b));
    }
    if (Math.abs(s) < 1e-12) {
      if (z0 > 0 || z1 < 0) return 0;
    } else {
      const a = z0 / s;
      const b = z1 / s;
      tn = Math.max(tn, Math.min(a, b));
      tf = Math.min(tf, Math.max(a, b));
    }
    return tf > tn && tf < Number.POSITIVE_INFINITY ? tf : 0;
  }

  /** A mass into a direction: with its building's openings there, if a line can pass them both. */
  private put(k: number, far: number, slope: number) {
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    if (this.inHi[k] >= this.inLo[k] && this.outHi[k] >= this.outLo[k]) {
      const a = Math.max(this.inLo[k], this.outLo[k]);
      const b = Math.min(this.inHi[k], this.outHi[k]);
      if (a <= b) {
        lo = a;
        hi = b;
      }
    }
    const solid = lo > hi;
    const at = k * K;
    let n = this.n[k];
    // (one that a solid one kept already outdoes — nearer and higher — adds nothing; a solid one outdoes those
    // farther and lower)
    for (let e = 0; e < n; e++) {
      const i = at + e;
      if (this.lo[i] > this.hi[i] && this.far[i] <= far && this.slope[i] >= slope) return;
    }
    if (solid)
      for (let e = n - 1; e >= 0; e--) {
        const i = at + e;
        if (far <= this.far[i] && slope >= this.slope[i]) {
          const last = at + --n;
          this.far[i] = this.far[last];
          this.slope[i] = this.slope[last];
          this.lo[i] = this.lo[last];
          this.hi[i] = this.hi[last];
        }
      }
    let i = at + n;
    if (n === K) {
      // (full: the lowest of them goes, if this one's higher)
      i = at;
      for (let e = 1; e < K; e++) if (this.slope[at + e] < this.slope[i]) i = at + e;
      if (this.slope[i] >= slope) {
        this.n[k] = n;
        return;
      }
    } else n++;
    this.far[i] = far;
    this.slope[i] = slope;
    this.lo[i] = lo;
    this.hi[i] = hi;
    this.n[k] = n;
    if (far < this.nearest) this.nearest = far;
    if (slope > this.highest) this.highest = slope;
  }

  /** Is all of this box (the world's) behind the masses laid? */
  hides(box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }): boolean {
    return this.hidesAt(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z);
  }
  hidesAt(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    if (!this.laid) return false;
    const x0 = ax - this.ex;
    const x1 = bx - this.ex;
    const z0 = az - this.ez;
    const z1 = bz - this.ez;
    // its nearest in plan: past the nearest mass, or nothing's in front of it
    const nx = x0 > 0 ? x0 : x1 < 0 ? -x1 : 0;
    const nz = z0 > 0 ? z0 : z1 < 0 ? -z1 : 0;
    const near = Math.hypot(nx, nz) - PAST;
    if (!(near > this.nearest)) return false;
    const y0 = ay - this.ey;
    const y1 = by - this.ey;
    const far = Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), Math.max(Math.abs(z0), Math.abs(z1)));
    // its highest and lowest slopes from the eye
    const top = y1 >= 0 ? y1 / near : y1 / far;
    if (!(top < this.highest)) return false;
    const foot = y0 >= 0 ? y0 / far : y0 / near;
    // the arc it spans (nearest > 0: the eye's outside it, its arc under half the round)
    const ref = Math.atan2(z0, x0);
    let lo = 0;
    let hi = 0;
    let d = turn(Math.atan2(z0, x1), ref);
    if (d < lo) lo = d;
    else if (d > hi) hi = d;
    d = turn(Math.atan2(z1, x0), ref);
    if (d < lo) lo = d;
    else if (d > hi) hi = d;
    d = turn(Math.atan2(z1, x1), ref);
    if (d < lo) lo = d;
    else if (d > hi) hi = d;
    if (hi - lo >= Math.PI) return false;
    const i0 = Math.floor((ref + lo) / STEP);
    const i1 = Math.floor((ref + hi) / STEP);
    for (let i = i0; i <= i1; i++) {
      const k = wrap(i);
      const at = k * K;
      let hid = false;
      for (let e = this.n[k] - 1; e >= 0; e--) {
        const j = at + e;
        if (
          this.far[j] < near &&
          top < this.slope[j] &&
          (this.lo[j] > this.hi[j] || top < this.lo[j] || foot > this.hi[j])
        ) {
          hid = true;
          break;
        }
      }
      if (!hid) return false;
    }
    return true;
  }
}
