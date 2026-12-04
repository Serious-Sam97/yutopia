import assert from "node:assert/strict";
import { test } from "node:test";
import { BufferAttribute, BufferGeometry, DataTexture, Group, Mesh, MeshBasicMaterial } from "three";
import { MemoryCount, type Obj } from "./memory";

const MB = 1048576;
const geo = (floats: number) => {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(floats), 3));
  return g;
};

test("each array once, the first owner keeping it; morphs, index and texture data counted", () => {
  const shared = geo(MB / 4); // 1 MB
  const a = new Group();
  a.add(new Mesh(shared), new Mesh(shared));
  const b = new Group();
  const g = geo(MB / 2); // 2 MB
  g.setIndex(new BufferAttribute(new Uint32Array(MB / 4), 1)); // 1 MB
  g.morphAttributes.position = [new BufferAttribute(new Float32Array(MB / 4), 3)]; // 1 MB
  const tex = new DataTexture(new Uint8Array(MB), 512, 512); // 1 MB
  b.add(new Mesh(g, new MeshBasicMaterial({ map: tex })), new Mesh(shared));
  const scene = new Group();
  scene.add(a, b);
  const n = new MemoryCount();
  n.tree("people", a as unknown as Obj);
  n.tree("cars", b as unknown as Obj);
  n.tree("other", scene as unknown as Obj);
  assert.equal(n.bytes.people, MB);
  assert.equal(n.bytes.cars, 5 * MB);
  assert.equal(n.bytes.other, undefined);
  assert.match(n.line(), /people 1 {2}templates 0 {2}cars 5 {2}/);
});

test("a kind over its budget is marked", () => {
  const n = new MemoryCount();
  n.geometry("cars", geo((70 * MB) / 4));
  assert.match(n.line(), /cars 70!/);
});
