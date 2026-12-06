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
/** (plan 172 phase 1, the rest) `hand`: turned with the mouse (drag — it stops turning by itself; the wheel brings
 *  it nearer); `lens`: through the glass — a narrow view, close, a little of it at a time (drag moves over it). */
export function peek(
  canvas: HTMLCanvasElement,
  prop: string,
  how: { hand?: boolean; lens?: boolean } = {},
): () => void {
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
  let unbind: (() => void) | null = null;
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
    const t0 = performance.now();
    // (in the hand: where the mouse has it; through the glass: a third of it in view, moved over)
    let yaw = 0;
    let pitch = 0;
    let near = how.lens ? 0.36 : 1;
    let px = 0;
    let py = 0;
    let held = false;
    let touched = false;
    const down = (e: PointerEvent) => {
      held = true;
      touched = true;
      px = e.clientX;
      py = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    const moved = (e: PointerEvent) => {
      if (!held) return;
      yaw += (e.clientX - px) * 0.012;
      pitch = Math.max(-1.3, Math.min(1.3, pitch + (e.clientY - py) * 0.012));
      px = e.clientX;
      py = e.clientY;
    };
    const up = () => {
      held = false;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      near = Math.max(how.lens ? 0.2 : 0.45, Math.min(how.lens ? 0.6 : 1.5, near * (e.deltaY > 0 ? 1.1 : 0.9)));
    };
    if (how.hand || how.lens) {
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", moved);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("wheel", wheel, { passive: false });
      unbind = () => {
        canvas.removeEventListener("pointerdown", down);
        canvas.removeEventListener("pointermove", moved);
        canvas.removeEventListener("pointerup", up);
        canvas.removeEventListener("wheel", wheel);
      };
    }
    const step = () => {
      if (dead) return;
      if (!touched) yaw = ((performance.now() - t0) / 1000) * (how.lens ? 0.25 : 0.7);
      pivot.rotation.y = yaw;
      pivot.rotation.x = pitch;
      cam.position.set(0, d * 0.55 * near, d * near);
      cam.lookAt(0, 0, 0);
      r.render(scene, cam);
      raf = requestAnimationFrame(step);
    };
    step();
  });
  return () => {
    dead = true;
    unbind?.();
    cancelAnimationFrame(raf);
    mat.dispose();
    r.dispose();
    r.forceContextLoss();
    letGoProps();
  };
}
