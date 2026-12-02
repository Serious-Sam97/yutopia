import { BoxGeometry, Group, type Material, Mesh } from "three";

// (plan 146 F6a) The police taser in the hand (a held kind: shared held.ts "taser") — a small yellow body, its black
// grip and the cartridge's black face at the front: a toy's place in the fist (chars/props.ts inHand "toy"), its
// barrel down the wrist's −y as a gun's (the torch's way). `mat` a prop material by colour (the view's).

const BODY = new BoxGeometry(0.036, 0.15, 0.05).translate(0, -0.06, 0.012);
const NOSE = new BoxGeometry(0.04, 0.03, 0.056).translate(0, -0.145, 0.012);
const GRIP = new BoxGeometry(0.032, 0.05, 0.075).translate(0, 0.005, -0.04);

export function taserModel(mat: (hex: string) => Material): Group {
  const g = new Group();
  g.name = "taser";
  const body = new Mesh(BODY, mat("#f2c230"));
  const nose = new Mesh(NOSE, mat("#16181b"));
  const grip = new Mesh(GRIP, mat("#16181b"));
  body.castShadow = true;
  g.add(body, nose, grip);
  return g;
}
