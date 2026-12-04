import type { Camera, Scene, WebGLRenderer } from "three";

/** (plan 161) A render aside the frame's — the rear-view mirror, a face of the cars' reflection probe — with the sun's
 *  shadow maps and the scene's matrices as the frame left them: each of these renders drew every shadow map again and
 *  walked every object's matrix (12–24 a second for the mirror, 6 a probe), for a picture a few hundred pixels wide
 *  where a frame-old shadow or place can't be told. */
export function renderAside(r: WebGLRenderer, scene: Scene, camera: Camera): void {
  const shadows = r.shadowMap.autoUpdate;
  const matrices = scene.matrixWorldAutoUpdate;
  r.shadowMap.autoUpdate = false;
  scene.matrixWorldAutoUpdate = false;
  try {
    r.render(scene, camera);
  } finally {
    r.shadowMap.autoUpdate = shadows;
    scene.matrixWorldAutoUpdate = matrices;
  }
}
