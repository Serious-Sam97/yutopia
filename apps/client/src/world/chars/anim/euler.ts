// Plan 137 phase 14 — a quaternion's XYZ Euler turn straight from it (three's `Euler.setFromQuaternion` builds a whole
// rotation matrix first: an eighth of the graph's time). The same numbers as three's: the matrix's terms it reads,
// worked out from the quaternion, its asin clamped, its gimbal-locked case.
import type { Euler, Quaternion } from "three";

/** `q` as an XYZ Euler turn, into `out` (as `out.setFromQuaternion(q, "XYZ")`); returns `out`. */
export function eulerOf(q: Quaternion, out: Euler): Euler {
  const { x, y, z, w } = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const m11 = 1 - (y * y2 + z * z2);
  const m12 = x * y2 - w * z2;
  const m13 = x * z2 + w * y2;
  const m22 = 1 - (x * x2 + z * z2);
  const m23 = y * z2 - w * x2;
  const m32 = y * z2 + w * x2;
  const m33 = 1 - (x * x2 + y * y2);
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  if (Math.abs(m13) < 0.9999999) return out.set(Math.atan2(-m23, m33), ey, Math.atan2(-m12, m11), "XYZ");
  return out.set(Math.atan2(m32, m22), ey, 0, "XYZ");
}
