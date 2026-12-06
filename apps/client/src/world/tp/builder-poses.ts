import { FALL_MS, LIE_MS, type Tool } from "@yutopia/shared/builder";

// (plan 148) The builder's moves as the 3D view draws them: a tool's swing as a pose (person3d.ts toolFrame), a felled
// tree's fall as an angle (builder3d.ts).

// (plan 149: the detective's kit too — held, never swung)
type ToolKind = Tool | "magnifier" | "printkit" | "meter" | "recorder";
// ── the swing ──
/** A tool's pose through its swing, `u` 0–1 (SWING_MS): where its grip is from the shoulders' middle (x right, y up,
 *  z ahead — the body's frame, m) and the way its handle runs from the grip to its head. The axe swings flat into a
 *  trunk at the waist; the hammer and the sledge come down over the shoulder. Rest (`u` null): the axe and the sledge
 *  on the right shoulder, the hammer hanging at the side. */
export function swingPose(
  tool: ToolKind,
  u: number | null,
): { grip: [number, number, number]; dir: [number, number, number] } {
  const rest: Pose =
    tool === "hammer"
      ? { grip: [0.24, -0.62, 0.06], dir: [0.05, -0.55, 0.85] }
      : tool === "magnifier"
        ? // (held up before the chest, its lens out ahead to look through)
          { grip: [0.1, -0.22, 0.34], dir: [-0.12, 0.8, 0.45] }
        : tool === "printkit"
          ? // (the little case hanging from the right hand at the side)
            { grip: [0.24, -0.6, 0.06], dir: [0.02, -1, 0.04] }
          : tool === "meter"
            ? // (plan 172: read in one hand — up before the chest where its dial's seen, the probe out ahead)
              { grip: [0.12, -0.2, 0.36], dir: [-0.04, 0.42, 0.9] }
            : tool === "recorder"
              ? // (plan 172: held up before the chest, listening)
                { grip: [0.12, -0.24, 0.3], dir: [-0.05, 0.95, 0.3] }
              : { grip: [0.16, -0.34, 0.24], dir: [0.08, 0.72, -0.68] };
  if (
    u === null ||
    u <= 0 ||
    u >= 1 ||
    tool === "magnifier" ||
    tool === "printkit" ||
    tool === "meter" ||
    tool === "recorder"
  )
    return norm(rest);
  const keys: [number, Pose][] =
    tool === "axe"
      ? [
          [0, rest],
          // (plan 154: a feller's diagonal — up and back over the right shoulder, the body wound…)
          [0.3, { grip: [0.34, 0.06, -0.06], dir: [0.45, 0.62, -0.64] }],
          [0.4, { grip: [0.38, 0.1, -0.02], dir: [0.5, 0.7, -0.5] }],
          // (…down across into the trunk ahead at the hip, the bit angled into the notch…)
          [0.56, { grip: [0.0, -0.36, 0.5], dir: [-0.36, -0.12, 0.92] }],
          // (…a moment in the wood, then worked free)
          [0.68, { grip: [-0.04, -0.4, 0.47], dir: [-0.42, -0.16, 0.89] }],
          [0.8, { grip: [0.08, -0.36, 0.38], dir: [-0.1, 0.2, 0.97] }],
          [1, rest],
        ]
      : [
          [0, rest],
          // (up over the right shoulder, the head behind…)
          [0.4, { grip: [0.18, 0.3, -0.02], dir: [0.05, 0.5, -0.86] }],
          // (…down hard ahead, the head low)
          [0.58, { grip: [0.05, -0.36, 0.42], dir: [0, -0.55, 0.84] }],
          [0.72, { grip: [0.05, -0.42, 0.4], dir: [0, -0.7, 0.7] }],
          [1, rest],
        ];
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const [u0, a] = keys[i];
  const [u1, b] = keys[i + 1];
  const k = Math.max(0, Math.min(1, (u - u0) / (u1 - u0 || 1)));
  // (eased: slow out of the wind-up, fast through the blow)
  const e = k * k * (3 - 2 * k);
  const mix = (p: readonly number[], q: readonly number[]) =>
    p.map((v, j) => v + (q[j] - v) * e) as [number, number, number];
  return norm({ grip: mix(a.grip, b.grip), dir: mix(a.dir, b.dir) });
}
type Pose = { grip: [number, number, number]; dir: [number, number, number] };
function norm(p: Pose): Pose {
  const l = Math.hypot(...p.dir) || 1;
  return { grip: [...p.grip], dir: [p.dir[0] / l, p.dir[1] / l, p.dir[2] / l] };
}
/** When in its swing a blow lands (0–1): the chips fly, the sound. */
export const BLOW_AT = 0.56;

// ── a felled tree ──
/** How far over a felled tree is (rad from upright, π/2 lying), `ms` since it began: falling slow then fast as a
 *  weight does (over FALL_MS), a little bounce off the ground, still. */
export function fallAngle(ms: number, rest = Math.PI / 2): number {
  const u = Math.max(0, ms / FALL_MS);
  const HIT = 0.82;
  // (plan 154 F2a: the first moment it only leans — the hinge holding — then goes; down to where it rests on the land
  // or on what stopped it, `rest`; the bounce off it smaller for a short fall)
  if (u < HIT) {
    const k = u / HIT;
    return rest * (0.04 * Math.min(1, k / 0.2) + 0.96 * k ** 2.3);
  }
  if (u >= 1) return rest;
  const v = (u - HIT) / (1 - HIT);
  const b = 0.09 * Math.min(1, rest / (Math.PI / 2));
  return rest - b * Math.sin(Math.PI * v) * (1 - v * 0.4) - 0.03 * Math.sin(Math.PI * 2 * v) * (1 - v);
}
/** A felled tree's look, `ms` since it began: how far over, how faded (1: there, 0: gone) — lying LIE_MS, then gone in
 *  half a second; (plan 154) its crown's shake — the leaning start, the impact — as a small angle across its fall. */
export function fallLook(
  ms: number,
  rest = Math.PI / 2,
): { angle: number; fade: number; done: boolean; shake: number } {
  const fade = ms < FALL_MS + LIE_MS ? 1 : Math.max(0, 1 - (ms - FALL_MS - LIE_MS) / 600);
  const u = ms / FALL_MS;
  const lean = u < 0.25 ? Math.sin(u * 60) * 0.025 * (1 - u / 0.25) : 0;
  const hit = u > 0.82 && u < 1.25 ? Math.sin((u - 0.82) * 48) * 0.05 * (1 - (u - 0.82) / 0.43) : 0;
  return { angle: fallAngle(ms, rest), fade, done: ms > FALL_MS + LIE_MS + 600, shake: lean + hit };
}
