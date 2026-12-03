import {
  type BufferGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { holdProps, letGoProps } from "./case3d";

// (plan 155 phase 2) The found card's close-up: the clue's thing turning slowly in a little window of its own (its own
// small renderer and two lights in its own scene — not the world's), made when the card shows, let go when it goes.
// Loaded lazily by hud/lamp/LampDetective.tsx.

/** Turn `prop` in `canvas` till the returned stop is called (nothing drawn if the prop isn't in the file) */
export function peek(canvas: HTMLCanvasElement, prop: string): () => void {
  let dead = false;
  let raf = 0;
  let renderer: WebGLRenderer | null = null;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  } catch {
    return () => {};
  }
  const r = renderer;
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  r.setSize(canvas.clientWidth || 160, canvas.clientHeight || 120, false);
  const scene = new Scene();
  scene.add(new HemisphereLight(0xdfe8f2, 0x5a5048, 1.6));
  const sun = new DirectionalLight(0xfff1dc, 2.2);
  sun.position.set(1.5, 3, 2);
  scene.add(sun);
  const cam = new PerspectiveCamera(30, (canvas.clientWidth || 160) / (canvas.clientHeight || 120), 0.01, 20);
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  let mesh: Mesh | null = null;
  void holdProps(r).then((m) => {
    if (dead) return;
    const geo: BufferGeometry | undefined = m.get(prop);
    if (!geo) return;
    geo.computeBoundingSphere();
    const s = geo.boundingSphere;
    if (!s) return;
    mesh = new Mesh(geo, mat);
    mesh.position.set(-s.center.x, -s.center.y, -s.center.z);
    const pivot = new Group();
    pivot.add(mesh);
    scene.add(pivot);
    const d = (s.radius / Math.tan((cam.fov * Math.PI) / 360)) * 1.15;
    cam.position.set(0, d * 0.55, d);
    cam.lookAt(0, 0, 0);
    const t0 = performance.now();
    const step = () => {
      if (dead) return;
      pivot.rotation.y = ((performance.now() - t0) / 1000) * 0.7;
      r.render(scene, cam);
      raf = requestAnimationFrame(step);
    };
    step();
  });
  return () => {
    dead = true;
    cancelAnimationFrame(raf);
    mat.dispose();
    r.dispose();
    r.forceContextLoss();
    letGoProps();
  };
}
