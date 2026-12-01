import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  type Object3D,
  Points,
  PointsMaterial,
} from "three";

// Plan 138 F7a: The Sims' change of clothes — a puff of sparkles round someone spinning into a new look at a wardrobe.
// A few dozen points spiralling up round them, twinkling, gone in a second and a half.

const N = 48;
const LIFE = 1.5;
let tex: CanvasTexture | null = null;
function star(): CanvasTexture {
  if (tex) return tex;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  if (g) {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.25, "rgba(200,235,255,0.9)");
    r.addColorStop(1, "rgba(120,200,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.fillRect(15, 2, 2, 28);
    g.fillRect(2, 15, 28, 2);
  }
  tex = new CanvasTexture(c);
  return tex;
}

export class Sparkles {
  private pts: Points;
  private pos = new Float32Array(N * 3);
  private seeds = Array.from({ length: N }, () => ({
    a: Math.random() * Math.PI * 2,
    r: 0.3 + Math.random() * 0.25,
    y: Math.random() * 0.3,
    up: 0.8 + Math.random() * 1.1,
    spin: 2 + Math.random() * 2.5,
  }));
  private t = 0;
  constructor(
    parent: Object3D,
    private height: number,
  ) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(this.pos, 3));
    this.pts = new Points(
      g,
      new PointsMaterial({
        size: 0.09,
        map: star(),
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        color: 0xbfe6ff,
      }),
    );
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 3;
    parent.add(this.pts);
    this.update(0);
  }
  /** On (false once it's over: dispose it). */
  update(dt: number): boolean {
    this.t += dt;
    const u = this.t / LIFE;
    for (let i = 0; i < N; i++) {
      const s = this.seeds[i];
      const a = s.a + this.t * s.spin;
      const r = s.r * (1 + u * 0.5);
      this.pos[i * 3] = Math.cos(a) * r;
      this.pos[i * 3 + 1] = (s.y + u * s.up) * this.height * 0.6;
      this.pos[i * 3 + 2] = Math.sin(a) * r;
    }
    (this.pts.geometry.attributes.position as BufferAttribute).needsUpdate = true;
    const m = this.pts.material as PointsMaterial;
    m.opacity = Math.max(0, Math.min(1, u * 6) * (1 - u));
    m.size = 0.06 + 0.05 * Math.abs(Math.sin(this.t * 14));
    return u < 1;
  }
  dispose() {
    this.pts.removeFromParent();
    this.pts.geometry.dispose();
    (this.pts.material as PointsMaterial).dispose();
  }
}
