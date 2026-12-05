import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, type Object3D } from "three";

// (docs/plan/168-transport-in-depth.md phase 2) The rear camera's guide lines: where the body's two back corners go
// over the next metres backing as the wheel is now — two strips on the ground that bend with it (red by the tail,
// amber, then green), a bar across at 1, 3 and 5 m. A trailer's are straight along it: it goes where it points.

const N = 14;
const LEN = 6;
const BARS = [1, 3, 5];
const HALF = 0.05;
const col = (s: number): [number, number, number] =>
  s < 1.5 ? [1, 0.23, 0.18] : s < 3.5 ? [1, 0.69, 0.18] : [0.27, 0.82, 0.42];

export class RearGuide {
  readonly mesh: Mesh;
  private readonly pos: Float32Array;
  private readonly geo = new BufferGeometry();
  private readonly mat = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: DoubleSide,
  });
  /** the heading last frame, and which way a turn of the wheel turns it (learned while it moves) */
  private aWas: number | null = null;
  private sign = 1;

  constructor() {
    // (two strips of N quads, and a quad a bar)
    const quads = 2 * N + BARS.length;
    this.pos = new Float32Array(quads * 4 * 3);
    const colour = new Float32Array(quads * 4 * 3);
    const index: number[] = [];
    for (let q = 0; q < quads; q++) {
      const s = q < 2 * N ? ((q % N) + 0.5) * (LEN / N) : BARS[q - 2 * N];
      const [r, g, b] = col(s);
      for (let k = 0; k < 4; k++) colour.set([r, g, b], (q * 4 + k) * 3);
      index.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3);
    }
    this.geo.setAttribute("position", new BufferAttribute(this.pos, 3));
    this.geo.setAttribute("color", new BufferAttribute(colour, 3));
    this.geo.setIndex(index);
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** This frame's lines. `tail`: the body's back, on the ground (the scene's); `a`: its heading; `width`: its body's;
   *  `axle`: how far ahead of the tail it pivots (its rear axle); `steer`: the wheel's angle (rad, 0 for a trailer),
   *  `base`: its wheelbase; `vf`: its speed along its heading (m/s), `dt` the frame's. */
  update(
    parent: Object3D,
    tail: { x: number; y: number; z: number },
    a: number,
    width: number,
    axle: number,
    steer: number,
    base: number,
    vf: number,
    dt: number,
  ) {
    if (this.mesh.parent !== parent) parent.add(this.mesh);
    this.mesh.visible = true;
    // (which way the wheel turns it: seen while it moves and steers — the heading's change over the way gone)
    if (this.aWas !== null && dt > 0 && Math.abs(vf) > 1 && Math.abs(steer) > 0.08) {
      const da = Math.atan2(Math.sin(a - this.aWas), Math.cos(a - this.aWas));
      const k = da / (vf * dt);
      if (Math.abs(k) > 0.004) this.sign = Math.sign(k * steer) || this.sign;
    }
    this.aWas = a;
    const kappa = base > 0 ? (this.sign * Math.tan(steer)) / base : 0;
    const P = this.pos;
    const y = tail.y + 0.06;
    // the pivot, backed `s` m: its place and heading
    let px = tail.x + Math.cos(a) * axle;
    let pz = tail.z + Math.sin(a) * axle;
    let th = a;
    const step = LEN / N;
    const corner = (side: number, off: number): [number, number] => [
      px - Math.cos(th) * axle - Math.sin(th) * (side * width * 0.5 + off),
      pz - Math.sin(th) * axle + Math.cos(th) * (side * width * 0.5 + off),
    ];
    const put = (i: number, x: number, z: number) => {
      P[i * 3] = x;
      P[i * 3 + 1] = y;
      P[i * 3 + 2] = z;
    };
    let was = [corner(-1, -HALF), corner(-1, HALF), corner(1, -HALF), corner(1, HALF)];
    let bar = 0;
    for (let i = 0; i < N; i++) {
      // (backing: the way gone is −step along its heading, the heading turning by −κ·step)
      px -= Math.cos(th) * step;
      pz -= Math.sin(th) * step;
      th -= kappa * step;
      const now = [corner(-1, -HALF), corner(-1, HALF), corner(1, -HALF), corner(1, HALF)];
      for (let sd = 0; sd < 2; sd++) {
        const q = (sd * N + i) * 4;
        put(q, was[sd * 2][0], was[sd * 2][1]);
        put(q + 1, was[sd * 2 + 1][0], was[sd * 2 + 1][1]);
        put(q + 2, now[sd * 2][0], now[sd * 2][1]);
        put(q + 3, now[sd * 2 + 1][0], now[sd * 2 + 1][1]);
      }
      // (a bar across where this step ends on one)
      if (bar < BARS.length && (i + 1) * step >= BARS[bar] - 1e-6) {
        const q = (2 * N + bar) * 4;
        const fx = Math.cos(th) * 0.06;
        const fz = Math.sin(th) * 0.06;
        put(q, now[0][0] - fx, now[0][1] - fz);
        put(q + 1, now[3][0] - fx, now[3][1] - fz);
        put(q + 2, now[0][0] + fx, now[0][1] + fz);
        put(q + 3, now[3][0] + fx, now[3][1] + fz);
        bar++;
      }
      was = now;
    }
    (this.geo.getAttribute("position") as BufferAttribute).needsUpdate = true;
  }

  hide() {
    this.mesh.visible = false;
    this.aWas = null;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
