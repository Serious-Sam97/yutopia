// Plan 137 phase 4 — the ground under the captured clips. The clips stand on a flat floor; the world isn't. Laid on
// what the graph plays (after the foot pins, before the legs are solved on the body: `fitOnModel`):
//   - each foot down set on the ground under its held point and tipped to it, along and across; over a stair's edge
//     it rests flat on the higher of its heel and ball (a ball on a tread going up, a heel going down), the rest of it
//     over the edge;
//   - each foot up carried over what's under it and near it — a riser ahead of its toes, behind its heel — easing over
//     an edge, never jumping it; in deep snow lifted out of it, the knee high;
//   - the hips let down for the lower foot down (never up: the body's height is the capsule's), on a spring;
//   - the trunk into the slope she's on (forward going up, a little back going down), into deep snow;
//   - a hand to a wall beside her when she's slow by it; her shoulder turned from someone passing close.
// GTA's ground IK and its "touch the wall" and "brush past" layers are the reference; nothing of theirs is used.
//
// Her space throughout: x her left, y up off her floor (the capsule's), z ahead. The ground's asked of the caller —
// heights off her floor, solid at shoulder height — so the world, the sandbox and the tests give their own.
import { Euler, Quaternion, Vector3 } from "three";
import type { JointName, Pose } from "../rig";
import { eulerOf } from "./euler";

export interface GroundIn {
  /** the ground's height under a point of her space (m off her floor: the capsule's feet) */
  at: (x: number, z: number) => number;
  /** whether there's something solid at her shoulders' height at a point of her space (a wall) */
  solid?: (x: number, z: number) => boolean;
  /** snow the feet go into (m deep; 0 none) */
  deep?: number;
  /** people near her (her space), to turn a shoulder from */
  people?: [number, number][];
  /** her speed (m/s): the hand goes to a wall only when she's slow by it */
  speed?: number;
  /** (phase 6) off the ground: the feet left as the clip has them, the hips' drop eased away */
  airborne?: boolean;
}
export interface GroundOut {
  pose: Pose;
  lift: [number, number, number];
  feet: number[];
  /** each foot's tip to the ground (her space, laid on its turn when its leg's solved) */
  tilt: [Quaternion, Quaternion];
  /** a hand put on a wall (her space, y up from her feet: `PersonModel.handsTo`) */
  hands: { L?: HandOn; R?: HandOn } | null;
  /** what each foot stands on and the hips' drop (m), for the probes */
  under: [number, number];
  drop: number;
}
export interface HandOn {
  at: [number, number, number];
  w: number;
  palm?: [number, number, number];
}

// (tools/art/anim/retarget.py: the sole SOLE under the rig's foot; its ball and heel; the floor in her space before
// the body's raised onto its sole)
const BALL = new Vector3(0, -0.061 - 0.021, 0.114);
const HEEL = new Vector3(0, -0.061 - 0.021, -0.082);
const FLOOR_Y = -0.021;
/** A foot's down from this close to the floor (m), all of it at the floor. */
const DOWN_BAND = 0.045;
/** Points along a sole's line, heel to ball, that it rests on. */
const SOLE_N = 6;
/** A step's edge: heel and ball this far apart in height (m). */
const EDGE = 0.03;
/** How far a slope tips a foot, across and along, at most (rad). */
const PITCH_MAX = 0.5;
const ROLL_MAX = 0.3;
/** The hips at most this far down (m); their spring's half-life (s). */
const DROP_MAX = 0.4;
const DROP_HALF = 0.07;
const REACH_K = 1.3;
/** …and up past this (m), at most this far (m). */
const RAISE_FROM = 0.01;
const RAISE_MAX = 0.08;
/** The trunk into a slope: this much of its angle going up, this much going down, at most (rad). */
const LEAN_UP = 0.4;
const LEAN_DOWN = 0.25;
const LEAN_MAX = 0.22;
/** In deep snow: the foot lifted this much of the depth mid-swing; the trunk leant on this much a metre. */
const DEEP_LIFT = 1.3;
const DEEP_LEAN = 0.35;
/** A wall's in reach for a hand this far off her shoulder (m), when she's slower than this (m/s). */
const WALL_REACH = 0.62;
const WALL_SLOW = 2.0;
/** A shoulder turned from someone this close (m), at most (rad). */
const BRUSH = 0.85;
const BRUSH_MAX = 0.4;

const _e = new Euler();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _v = new Vector3();
const _h = new Vector3();
const _b = new Vector3();
const _ax = new Vector3();
const _p = new Vector3();
const UP = new Vector3(0, 1, 0);

/** A critically damped spring toward `to` (half-life `half`, s): [x, v] stepped by `dt`. */
function spring(x: number, v: number, to: number, half: number, dt: number): [number, number] {
  const y = (4 * Math.LN2) / half / 2;
  const d = x - to;
  const j = v + d * y;
  const e = Math.exp(-y * dt);
  return [to + e * (d + j * dt), e * (v - j * y * dt)];
}
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (x: number) => x * x * (3 - 2 * x);

function footTurn(pose: Pose, S: "L" | "R", out: Quaternion): Quaternion {
  out.identity();
  for (const j of ["hips", `thigh${S}`, `knee${S}`, `ankle${S}`] as const) {
    const e = pose[j as JointName] ?? [0, 0, 0];
    out.multiply(_q2.setFromEuler(_e.set(e[0], e[1], e[2], "XYZ")));
  }
  return out;
}
/** `pose[j]` turned by `q` after its own (in its own frame) — a small lean laid on a joint. */
function turnLocal(pose: Pose, j: JointName, x: number, y: number, z: number) {
  const e = pose[j] ?? [0, 0, 0];
  _q.setFromEuler(_e.set(e[0], e[1], e[2], "XYZ")).multiply(_q2.setFromEuler(_e.set(x, y, z, "XYZ")));
  eulerOf(_q, _e);
  pose[j] = [_e.x, _e.y, _e.z];
}

export class GroundFit {
  private up: [number, number] = [0, 0];
  private upV: [number, number] = [0, 0];
  private drop = 0;
  private dropV = 0;
  private needWas = 0;
  private needV = 0;
  private lean = 0;
  private leanV = 0;
  private wall: [number, number] = [0, 0];
  private wallV: [number, number] = [0, 0];
  private wallAt: [number, number] = [0.4, 0.4];
  private brush = 0;
  private brushV = 0;
  private front = 0;
  private frontV = 0;
  private frontAt = 0.4;
  /** the last frame's: a foot let go of in the air eases from where it was */
  private first = true;

  apply(
    pose: Pose,
    lift: [number, number, number],
    feet: number[],
    down: [number, number],
    g: GroundIn,
    dt: number,
  ): GroundOut {
    const out: Pose = { ...pose };
    const ft = [...feet];
    const tilt: [Quaternion, Quaternion] = [new Quaternion(), new Quaternion()];
    if (g.airborne) {
      [this.drop, this.dropV] = spring(this.drop, this.dropV, 0, DROP_HALF, dt);
      this.up = [0, 0];
      this.upV = [0, 0];
      this.first = true;
      return {
        pose: out,
        lift: [lift[0], lift[1] + this.drop, lift[2]],
        feet: ft,
        tilt,
        hands: null,
        under: [0, 0],
        drop: this.drop,
      };
    }
    const under: [number, number] = [0, 0];
    // (the hips to the lower foot down — down, or up when both feet down stand over the shown body's floor: a
    // body eased up a flight trails its feet, a riser or so under them)
    let want = Number.POSITIVE_INFINITY;
    let anyDown = false;
    const deep = g.deep ?? 0;
    for (const s of [0, 1] as const) {
      const S = s === 0 ? "L" : "R";
      const q = footTurn(pose, S, _q.clone());
      const A = _v.set(ft[s * 3], ft[s * 3 + 1], ft[s * 3 + 2]);
      const H = _h.copy(HEEL).applyQuaternion(q).add(A);
      const B = _b.copy(BALL).applyQuaternion(q).add(A);
      // (how much it's down: the clip's word, else by its lower point off the floor it stood on)
      const low = Math.min(H.y, B.y) - FLOOR_Y;
      const w = down[s] ? 1 : smooth(clamp(1 - low / DOWN_BAND, 0, 1));
      const fx = B.x - H.x;
      const fz = B.z - H.z;
      const len = Math.hypot(fx, fz) || 1;
      const ux = fx / len;
      const uz = fz / len;
      const gh = g.at(H.x, H.z);
      const gb = g.at(B.x, B.z);
      const mx = (H.x + B.x) / 2;
      const mz = (H.z + B.z) / 2;
      // (across, a sole's width each side: its left edge, its right)
      const gl = g.at(mx + uz * 0.045, mz - ux * 0.045);
      const gr = g.at(mx - uz * 0.045, mz + ux * 0.045);
      // down: settled onto the ground — tipped to it on a slope (about the point it's held by), then raised till the
      // lowest of its sole's line meets the ground under it: on a stair's edge it rests on the nosing as the clip
      // has it turned, the rest of it over the edge (a heel up rolling over it, a ball out over the step below)
      // (an edge is a step, not a slope: on a slope the sole's middle is halfway between its heel's height and its
      // ball's — 20° is 7 cm over a foot; over a stair's edge it's at one of them)
      const gm = g.at(mx, mz);
      const edge = Math.abs(gb - gh) > EDGE && Math.abs(gm - (gb + gh) / 2) > 0.25 * Math.abs(gb - gh);
      if (w > 1e-3 && !edge) {
        const pitch = clamp(Math.atan2(gb - gh, len), -PITCH_MAX, PITCH_MAX) * w;
        const roll = clamp(Math.atan2(gl - gr, 0.09), -ROLL_MAX, ROLL_MAX) * w;
        _ax.set(ux, 0, uz).cross(UP).negate(); // (up × way: her side axis)
        tilt[s].setFromAxisAngle(_ax, -pitch);
        tilt[s].premultiply(_q2.setFromAxisAngle(_ax.set(ux, 0, uz), roll));
      }
      // (tipped about the point the clip holds — the legs keep that one still —, a foot not held about its ankle)
      const pivot = (down[s] & 2 ? B : down[s] & 1 ? H : A).clone();
      // (what's raised beyond the clip's own height over its floor: on flat ground nothing)
      let rest = Number.NEGATIVE_INFINITY;
      let own = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= SOLE_N; i++) {
        own = Math.min(own, _p.copy(H).lerp(B, i / SOLE_N).y - FLOOR_Y);
        const P = _p
          .copy(H)
          .lerp(B, i / SOLE_N)
          .sub(pivot)
          .applyQuaternion(tilt[s])
          .add(pivot);
        rest = Math.max(rest, g.at(P.x, P.z) - (P.y - FLOOR_Y));
      }
      rest += Math.max(0, own);
      // up: over what's under it and near it — ahead of its toes, behind its heel, the first rise found and its
      // edge found between samples (less a centimetre a centimetre off: a cone); in deep snow lifted out of it
      let air = Math.max(gh, gb);
      if (w < 1) {
        const cone = (x: number, z: number, dx: number, dz: number, base: number) => {
          for (let d = 0.04; d <= 0.2 + 1e-6; d += 0.04) {
            const h = g.at(x + dx * d, z + dz * d);
            if (h <= base + 0.005) continue;
            let lo = d - 0.04;
            let hi = d;
            for (let n = 0; n < 5; n++) {
              const mid = (lo + hi) / 2;
              if (g.at(x + dx * mid, z + dz * mid) > base + 0.005) hi = mid;
              else lo = mid;
            }
            return h - hi;
          }
          return base;
        };
        air = Math.max(air, cone(B.x, B.z, ux, uz, gb), cone(H.x, H.z, -ux, -uz, gh));
      }
      // (deep snow: lifted most as the foot comes through under and ahead of the hips — the knee up, stepping out of it
      // — and least behind her, where it leaves: lifted all swing long it was a heel kicked up behind)
      const zr = A.z - lift[2];
      const knee = smooth(clamp(1 - Math.abs(zr - 0.12) / 0.55, 0, 1));
      const target = w * rest + (1 - w) * (air + deep * DEEP_LIFT * knee);
      // (down: exactly there — a lag is a sink; up: on a quick spring, so an edge crossed eases — and never into the
      // ground: no point of its sole's line under what's under it, a riser or a slope rising ahead)
      if (w > 0.98 || this.first) {
        this.up[s] = target;
        this.upV[s] = 0;
      } else {
        [this.up[s], this.upV[s]] = spring(this.up[s], this.upV[s], target, 0.035, dt);
        let floor = Number.NEGATIVE_INFINITY;
        // (its sole as it'll be shown: a foot up is tipped about its ankle — the legs keep a held point only)
        for (let i = 0; i <= SOLE_N; i++) {
          const P = _p
            .copy(H)
            .lerp(B, i / SOLE_N)
            .sub(A)
            .applyQuaternion(tilt[s])
            .add(A);
          floor = Math.max(floor, g.at(P.x, P.z) - (P.y - FLOOR_Y));
        }
        if (this.up[s] < floor) {
          this.up[s] = floor;
          this.upV[s] = Math.max(0, this.upV[s]);
        }
      }
      ft[s * 3 + 1] += this.up[s];
      under[s] = rest;
      // (the hips let down for it by its ankle's own drop too: a foot tipped about its held point lowers its ankle —
      // uphill a rear foot's, its toes up the slope)
      const dy = _p.copy(A).sub(pivot).applyQuaternion(tilt[s]).add(pivot).y - A.y;
      // (a foot below her a little further still: the leg reaching down and back for it is longer than its height
      // alone — uphill the rear foot hung 2 cm short)
      const below = rest + Math.min(0, dy);
      if (w > 0.2) {
        anyDown = true;
        want = Math.min(want, (below < 0 ? below * REACH_K : below) * w);
      }
    }
    // the hips let down as far as the lower foot down needs (each foot by how far down it is) — on a spring, led by
    // how fast what's needed moves (on a slope a foot down sinks under her steadily: a spring alone trailed it 4 cm)
    // (up only past a centimetre — a clip's foot dipping a few millimetres under its floor lifts nothing — and a little:
    // raised further, a trailing foot leaving a lower tread was out of reach and swung into the riser ahead)
    const need = anyDown ? clamp(want > 0 ? Math.max(0, want - RAISE_FROM) : want, -DROP_MAX, RAISE_MAX) : 0;
    if (this.first) {
      this.drop = need;
      this.dropV = 0;
      this.needWas = need;
    } else {
      const nv = (need - this.needWas) / Math.max(dt, 1e-4);
      this.needV += (clamp(nv, -3, 3) - this.needV) * (1 - Math.exp(-dt / 0.05));
      this.needWas = need;
      const y = (4 * Math.LN2) / DROP_HALF / 2;
      [this.drop, this.dropV] = spring(
        this.drop,
        this.dropV,
        clamp(need + (this.needV * 2) / y, -DROP_MAX, RAISE_MAX),
        DROP_HALF,
        dt,
      );
      // (never long short of a lower foot's need: the leg can't reach past it — what's short caught up in ~15 ms)
      if (this.drop > need) this.drop = need + (this.drop - need) * Math.exp(-dt / 0.015);
    }
    const L: [number, number, number] = [lift[0], lift[1] + this.drop, lift[2]];
    // the trunk into the slope she's on (its height half a metre ahead less half a metre behind), into deep snow
    const ahead = g.at(0, 0.5) - g.at(0, -0.5);
    const a = Math.atan(ahead);
    const lw = clamp(a > 0 ? a * LEAN_UP : a * LEAN_DOWN, -LEAN_MAX, LEAN_MAX) + deep * DEEP_LEAN;
    [this.lean, this.leanV] = spring(this.lean, this.leanV, lw, 0.18, dt);
    if (Math.abs(this.lean) > 1e-4) {
      turnLocal(out, "spine", this.lean * 0.5, 0, 0);
      turnLocal(out, "chest", this.lean * 0.4, 0, 0);
      // (the head kept on the way ahead: it gives back most of it)
      turnLocal(out, "neck", -this.lean * 0.6, 0, 0);
    }
    // her shoulder from someone passing close (the nearer, beside or ahead of her): the near shoulder back
    let bw = 0;
    for (const [px, pz] of g.people ?? []) {
      if (pz < -0.4 || pz > 1.0) continue;
      const r = Math.hypot(px, pz);
      const k = smooth(clamp((BRUSH - r) / 0.4, 0, 1));
      if (k > Math.abs(bw)) bw = k * (px >= 0 ? 1 : -1);
    }
    [this.brush, this.brushV] = spring(this.brush, this.brushV, bw * BRUSH_MAX, 0.12, dt);
    if (Math.abs(this.brush) > 1e-4) {
      turnLocal(out, "spine", 0, this.brush * 0.35, 0);
      turnLocal(out, "chest", 0, this.brush * 0.65, -this.brush * 0.15);
    }
    // a hand to a wall beside her, slow by it: the first solid out from her shoulder, at its height; a wall right
    // ahead, her right hand flat on it (her left when it's nearer that side)
    let hands: GroundOut["hands"] = null;
    let front = 0;
    if (g.solid && (g.speed ?? 0) < WALL_SLOW)
      for (let z = 0.25; z <= 0.56 + 1e-6; z += 0.04)
        if (g.solid(0, z)) {
          front = z;
          break;
        }
    if (front) this.frontAt = front;
    [this.front, this.frontV] = spring(this.front, this.frontV, front ? 1 : 0, 0.2, dt);
    for (const s of [0, 1] as const) {
      const side = s === 0 ? 1 : -1;
      let d = 0;
      if (g.solid && (g.speed ?? 0) < WALL_SLOW)
        for (let x = 0.2; x <= WALL_REACH + 1e-6; x += 0.04)
          if (g.solid(side * x, 0.12)) {
            d = x;
            break;
          }
      if (d) this.wallAt[s] = d;
      [this.wall[s], this.wallV[s]] = spring(this.wall[s], this.wallV[s], d ? 1 : 0, 0.2, dt);
      if (this.wall[s] > 0.01) {
        hands ??= {};
        hands[s === 0 ? "L" : "R"] = {
          at: [side * (this.wallAt[s] - 0.03), 1.22, 0.16],
          w: clamp(this.wall[s], 0, 1),
          palm: [side, 0, 0],
        };
      }
    }
    if (this.front > 0.01 && !hands?.R) {
      hands ??= {};
      hands.R = { at: [-0.14, 1.3, this.frontAt - 0.04], w: clamp(this.front, 0, 1), palm: [0, 0, 1] };
    }
    this.first = false;
    return { pose: out, lift: L, feet: ft, tilt, hands, under, drop: this.drop };
  }
}

/** Stairs ahead of her (along her z, from just behind her to 2 m on): two edges or more evenly spaced — each a jump
 *  of 4 cm or more the same way — their tread (m apart), rise (m, + up) and the distance to the next edge ahead
 *  (m); else null. GTA steps a stair a tread or two at a time: the graph matches its stride to it. */
export function stairsAhead(
  at: (x: number, z: number) => number,
): { tread: number; rise: number; next: number } | null {
  const edges: [number, number][] = [];
  let was = at(0, -0.4);
  for (let z = -0.38; z <= 2.0 + 1e-6; z += 0.02) {
    const h = at(0, z);
    if (Math.abs(h - was) > 0.04) edges.push([z - 0.01, h - was]);
    was = h;
  }
  if (edges.length < 2) return null;
  const sign = Math.sign(edges[0][1]);
  const gaps: number[] = [];
  for (let i = 1; i < edges.length; i++) {
    if (Math.sign(edges[i][1]) !== sign) break;
    gaps.push(edges[i][0] - edges[i - 1][0]);
  }
  if (!gaps.length) return null;
  const tread = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  if (tread < 0.18 || tread > 0.5 || gaps.some((g) => Math.abs(g - tread) > 0.3 * tread)) return null;
  const rise = edges.slice(0, gaps.length + 1).reduce((a, e) => a + e[1], 0) / (gaps.length + 1);
  const ahead = edges.find((e) => e[0] > 0);
  return { tread, rise, next: ahead ? ahead[0] : edges[edges.length - 1][0] + tread };
}
