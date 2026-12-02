// The lorry's trailer (docs/plan/145-transport.md, F6a): an 11 m box on its own two axles at the back, its kingpin on
// the tractor's fifth wheel — kinematic, not on Jolt. The driver's client pulls it along (`followTrailer`: its axles
// roll only along its own length — the standard trailer's dθ/dt = v / L · sin(ψ − θ), done as a pull so it's the same
// forward and backing) and says its angle (`car:trailer`); everyone else draws it from the Vehicle's `trailer`, a parked
// lorry from its props' `trailer`.
//
// Poses as Vehicle x/z/a and parkedPose: the tractor's centre of gravity on the floor (x, z), its heading `a` (its nose
// along (cos a, sin a)). `rel`: the trailer's yaw less the tractor's (rad, the same sense as `a`); 0 straight behind.

export const TRAILER = {
  /** the fifth wheel (the kingpin's centre): this far behind the tractor's centre of gravity (m) — 0.3 m ahead of its
   *  back axle (shared specs LORRY: the back axle 2.0 m behind) */
  hitch: 1.7,
  /** the trailer's length (m), its front this far ahead of the kingpin */
  length: 11,
  front: 1.2,
  /** its two axles' middle, this far behind the kingpin (m): the length it swings on (L) */
  axle: 7.6,
  /** its axles' own spacing (m), its wheels' radius and track */
  axles: 1.31,
  wheelR: 0.45,
  track: 2.04,
  /** its box: the width, the floor's height and the roof's (m) */
  width: 2.5,
  floor: 1.25,
  height: 3.95,
  /** the most it swings round off straight (rad): a jack-knife held at ~80° */
  most: (80 * Math.PI) / 180,
} as const;

/** The rear doors' middle behind the kingpin (m). */
export const TRAILER_BACK = TRAILER.length - TRAILER.front;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The fifth wheel (the kingpin) in the world from the tractor's pose. */
export function trailerHitch(x: number, z: number, a: number): { x: number; z: number } {
  return { x: x - Math.cos(a) * TRAILER.hitch, z: z - Math.sin(a) * TRAILER.hitch };
}

/** The trailer's own heading (world) from the tractor's and its angle to it. */
export const trailerYaw = (a: number, rel: number): number => wrap(a + rel);

/** The middle of the trailer's rear doors (on the floor, world x/z) from the tractor's pose (x, z, heading a) and the
 *  trailer's angle to it: where a dock's back-in is judged. */
export function trailerBack(x: number, z: number, a: number, rel: number): { x: number; z: number } {
  const h = trailerHitch(x, z, a);
  const t = a + rel;
  return { x: h.x - Math.cos(t) * TRAILER_BACK, z: h.z - Math.sin(t) * TRAILER_BACK };
}

/** The middle of its axles (world x/z). */
export function trailerAxle(x: number, z: number, a: number, rel: number): { x: number; z: number } {
  const h = trailerHitch(x, z, a);
  const t = a + rel;
  return { x: h.x - Math.cos(t) * TRAILER.axle, z: h.z - Math.sin(t) * TRAILER.axle };
}

/** The trailer pulled from one tractor pose to the next: its axles kept where they were but drawn along its length
 *  toward the hitch's new place (forward and backing alike: they never slide sideways); its angle held within
 *  `TRAILER.most`. The angle to the tractor after. */
export function followTrailer(
  rel: number,
  from: { x: number; z: number; a: number },
  to: { x: number; z: number; a: number },
): number {
  const ax = trailerAxle(from.x, from.z, from.a, rel);
  const h = trailerHitch(to.x, to.z, to.a);
  const dx = h.x - ax.x;
  const dz = h.z - ax.z;
  // (a jump — teleported, a new driver — or nothing moved: it keeps its angle)
  const d = Math.hypot(dx, dz);
  if (!(d > 1e-6) || Math.abs(d - TRAILER.axle) > 3) return clampTrailer(rel);
  return clampTrailer(wrap(Math.atan2(dz, dx) - to.a));
}

/** An angle held within the jack-knife's stop. */
export const clampTrailer = (rel: number): number => {
  const r = wrap(Number.isFinite(rel) ? rel : 0);
  return r > TRAILER.most ? TRAILER.most : r < -TRAILER.most ? -TRAILER.most : r;
};
