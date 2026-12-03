import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Group,
  type Material,
  Matrix4,
  Mesh,
  Object3D,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// (plan 146 F6a; plan 152 phase 5) The police taser in the hand (a held kind: shared held.ts "taser"). Its frame is
// the toy's place in the fist (chars/props.ts inHand "toy"): the barrel down the wrist's −y (a gun's way, the torch's),
// up +z, its grip out along −z. Two models in that one frame:
//   - the drawn one (three boxes: the yellow body, the black grip, the cartridge's black face) — at once;
//   - the life look's (tools/art/guns/build_guns.py --only taser → public/life/guns/taser.glb, after the X2: an angled
//     grip in its guard, a two-bay cartridge, a laser under the nose, the status screen and LED at the back), swapped
//     in the first frame it's drawn after the view has it loaded (`life`: the view's lifeGun("taser")).
// Its points stay put whichever is shown: "taser-laser" (the laser's lens — taserLaser), "taser-muzzle" and
// "taser-muzzle2" (the cartridge's top and bottom bays). `mat` a prop material by colour (the view's).

const BODY = new BoxGeometry(0.036, 0.15, 0.05).translate(0, -0.06, 0.012);
const NOSE = new BoxGeometry(0.04, 0.03, 0.056).translate(0, -0.145, 0.012);
const GRIP = new BoxGeometry(0.032, 0.05, 0.075).translate(0, 0.005, -0.04);

/** The GLB's frame (three's: +x the barrel, +y up, +z its right) into the hand's (the barrel −y, up +z): and its grip
 *  point (the fist's middle, the GLB's origin) where the drawn grip's middle is. */
const LIFE_Q = new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(new Vector3(0, -1, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0)),
);
const LIFE_AT = new Vector3(0, 0.005, -0.04);
/** a point of the GLB (Blender's gun frame: +x barrel, +y left, +z up — guns.py taser()) in the hand's frame */
const pt = (x: number, _y: number, z: number) => new Vector3(0, -x + LIFE_AT.y, z + LIFE_AT.z);
const POINTS: [string, Vector3][] = [
  ["taser-laser", pt(0.131, 0, 0.0225)],
  ["taser-muzzle", pt(0.163, 0, 0.065)],
  ["taser-muzzle2", pt(0.163, 0, 0.043)],
];

export function taserModel(mat: (hex: string) => Material, life?: () => Object3D | null): Group {
  const g = new Group();
  g.name = "taser";
  const body = new Mesh(BODY, mat("#f2c230"));
  const nose = new Mesh(NOSE, mat("#16181b"));
  const grip = new Mesh(GRIP, mat("#16181b"));
  body.castShadow = true;
  const drawn = [body, nose, grip];
  g.add(...drawn);
  for (const [name, at] of POINTS) {
    const o = new Object3D();
    o.name = name;
    o.position.copy(at);
    g.add(o);
  }
  if (!life) return g;
  const swap = (): boolean => {
    const scene = life();
    if (!scene) return false;
    const src = scene.getObjectByName("taser") ?? scene;
    const m = src.clone(true);
    m.name = "taser-life";
    m.position.copy(LIFE_AT);
    m.quaternion.copy(LIFE_Q);
    m.traverse((o) => {
      if ((o as Mesh).isMesh) o.castShadow = true;
    });
    g.add(m);
    for (const d of drawn) d.visible = false;
    return true;
  };
  if (!swap()) {
    // (not loaded yet: asked again each time the body's drawn, till it's in)
    body.onBeforeRender = () => {
      if (swap()) body.onBeforeRender = () => {};
    };
  }
  return g;
}

/** The laser's lens of a taser (taserModel's): where its red dot's line starts. */
export const taserLaser = (g: Object3D): Object3D | null => g.getObjectByName("taser-laser") ?? null;

let dotTex: CanvasTexture | null = null;
/** The laser's red dot, for where the aim falls: an additive sprite (no light), ~4 cm, drawn over what it's on. */
export function taserDot(): Sprite {
  if (!dotTex) {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const x = c.getContext("2d");
    if (x) {
      const r = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      r.addColorStop(0, "rgba(255,235,230,1)");
      r.addColorStop(0.18, "rgba(255,40,30,1)");
      r.addColorStop(0.5, "rgba(255,20,10,.35)");
      r.addColorStop(1, "rgba(255,0,0,0)");
      x.fillStyle = r;
      x.fillRect(0, 0, 32, 32);
    }
    dotTex = new CanvasTexture(c);
  }
  const s = new Sprite(
    new SpriteMaterial({ map: dotTex, blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false }),
  );
  s.name = "taser-dot";
  s.scale.setScalar(0.04);
  s.renderOrder = 10;
  return s;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => {
  const b = new BoxGeometry(w, h, d);
  if (rx) b.rotateX(rx);
  return b.translate(x, y, z);
};
let HOLSTER: { shell: ReturnType<typeof mergeGeometries>; back: BoxGeometry } | null = null;
/** The taser's holster on the duty belt: a black polymer shell the taser sits in barrel down, its yellow back and
 *  black grip out of the top. Its origin at the belt clip; +y up, +z out of the body (away from the hip), x along the
 *  belt (+x the wearer's front, for the right hip). */
export function taserHolster(mat: (hex: string) => Material): Group {
  HOLSTER ??= {
    shell: mergeGeometries([
      // (the shell, moulded round the body; the clip's paddle against the belt)
      box(0.048, 0.14, 0.05, 0.004, -0.07, 0.032),
      box(0.04, 0.012, 0.054, 0.004, -0.144, 0.032),
      box(0.03, 0.07, 0.008, 0, -0.02, 0.004),
      // (the grip out of the top, raked back)
      box(0.03, 0.075, 0.028, -0.026, 0.035, 0.032, 0),
    ]),
    back: box(0.038, 0.022, 0.04, 0.004, 0.011, 0.032),
  };
  const g = new Group();
  g.name = "taser-holster";
  const shell = new Mesh(HOLSTER.shell, mat("#141618"));
  const back = new Mesh(HOLSTER.back, mat("#f2c230"));
  shell.castShadow = true;
  g.add(shell, back);
  return g;
}
