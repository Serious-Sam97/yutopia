// (plan 169 phase 8) The law's own things out in the world: the spike strips laid on the road (the board's
// `strips`) — a dark band 4.5 m long with its teeth up. Its own chunk: loaded once there's a strip to draw.

import { type LawStrip, STRIP } from "@yutopia/shared/law";
import { BoxGeometry, ConeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { loadGrounds } from "../grounds-load";

interface Host {
  tp: { scene: { add(o: Group): void; remove(o: Group): void } } | null | undefined;
}
let root: Group | null = null;
let rootFor: unknown = null;
let shown = "";
const band = new MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.9 });
const steel = new MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.35, metalness: 0.8 });
const bandGeo = new BoxGeometry(STRIP.len, 0.025, 0.22).translate(STRIP.len / 2, 0.0125, 0);
const toothGeo = new ConeGeometry(0.018, 0.07, 5).translate(0, 0.06, 0);
const TEETH = 44;

/** The strips as the board has them: made, moved, taken away. */
export function lawStrips(c: Host, strips: LawStrip[]) {
  const tp = c.tp;
  if (!tp) return;
  const key = strips.map((s) => `${s.id}:${s.x}:${s.y}:${s.a}`).join("|");
  if (key === shown && rootFor === tp) return;
  shown = key;
  void loadGrounds().then((G) => {
    if (c.tp !== tp || shown !== key) return;
    if (root && rootFor !== tp) root = null;
    if (root) {
      tp.scene.remove(root);
      for (const ch of root.children) for (const m of ch.children) if (m instanceof InstancedMesh) m.dispose();
    }
    root = new Group();
    rootFor = tp;
    for (const s of strips) {
      const g = new Group();
      g.add(new Mesh(bandGeo, band));
      const teeth = new InstancedMesh(toothGeo, steel, TEETH);
      const m = new Matrix4();
      for (let i = 0; i < TEETH; i++) {
        m.makeTranslation(((i + 0.5) / TEETH) * STRIP.len, 0, i % 2 ? 0.06 : -0.06);
        teeth.setMatrixAt(i, m);
      }
      g.add(teeth);
      // (the floor's x, y are the scene's x, z; a heading of `a` there is a turn of −a about the scene's y)
      g.position.set(s.x, G.terrainAt(s.x, s.y) + 0.02, s.y);
      g.rotation.y = -s.a;
      root.add(g);
    }
    tp.scene.add(root);
  });
}
