import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, BoxGeometry, Group, Mesh, type Object3D, PerspectiveCamera, Scene } from "three";
import { type Gather, lazyMatrices, quiet, seal } from "./lazy-matrices";

// The lazy pass (Low and Lowest) makes the same world matrices as three's own, whatever moved:
// each frame of a run of moves, its matrices against a twin scene's, updated three's way.

function world(): { scene: Scene; all: Object3D[] } {
  const scene = new Scene();
  const all: Object3D[] = [];
  const geo = new BoxGeometry(1, 1, 1);
  const add = (parent: Object3D, o: Object3D) => {
    parent.add(o);
    all.push(o);
    return o;
  };
  for (let i = 0; i < 3; i++) {
    const g = add(scene, new Group());
    g.position.set(i * 5, 0, -i);
    for (let j = 0; j < 3; j++) {
      const m = add(g, new Mesh(geo));
      m.position.set(j, j * 0.5, 0);
      add(m, new Mesh(geo)).position.set(0, 1, 0);
    }
  }
  // a still one (its parts' matrices made once, by hand), and a camera (its own pass)
  const still = add(scene, new Group());
  still.position.set(-4, 0, 2);
  for (let j = 0; j < 2; j++) {
    const p = add(still, new Mesh(geo));
    p.position.set(j, 0, 1);
    p.updateMatrix();
    p.matrixAutoUpdate = false;
  }
  add(all[0], new PerspectiveCamera()).position.set(0, 2, 3);
  return { scene, all };
}

function close(a: Object3D, b: Object3D, what: string) {
  const x = a.matrixWorld.elements;
  const y = b.matrixWorld.elements;
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(x[i] - y[i]) < 1e-9, `${what}: element ${i}, ${x[i]} ≠ ${y[i]}`);
}

test("the lazy pass makes three's matrices, frame after frame", () => {
  const lazy = world();
  const ref = world();
  seal(lazy.all[lazy.all.length - 4]); // (the still group: nothing under it moves)
  const moves: ((w: { all: Object3D[] }) => void)[] = [
    () => {},
    (w) => w.all[0].position.set(1, 2, 3), // a group: everything under it
    (w) => {
      w.all[2].rotation.y = 0.7; // a leaf
    },
    (w) => w.all[4].scale.set(2, 1, 1),
    () => {}, // (nothing: all as it was)
    (w) => w.all[8].add(w.all[2]), // moved to another parent, the same place in it
    (w) => {
      // set by hand, not auto
      const o = w.all[5];
      o.matrixAutoUpdate = false;
      o.matrix.makeTranslation(3, 3, 3);
    },
    (w) => w.all[w.all.length - 4].position.set(0, 1, 0), // the still group moved: its parts with it
    (w) => w.all[1].removeFromParent(),
  ];
  for (const [i, move] of moves.entries()) {
    move(lazy);
    move(ref);
    lazyMatrices(lazy.scene);
    ref.scene.updateMatrixWorld();
    for (const [k, o] of lazy.all.entries()) close(o, ref.all[k], `move ${i}, object ${k}`);
  }
});

test("it gathers what's low enough under the root, shown", () => {
  const { scene, all } = world();
  const g: Gather = { root: all[0], below: 1.6, out: [] };
  lazyMatrices(scene, g);
  const got = g.out.filter((x) => !(x instanceof Box3));
  // (a mesh's box takes in its children: the first mesh, to 1.5 with its child, and that child;
  // the next tops out at 2. By identity — a failed deep compare prints three's whole scene)
  assert.equal(got.length, 2);
  assert.ok(got[0] === all[1] && got[1] === all[2]);
  all[1].visible = false;
  g.out.length = 0;
  lazyMatrices(scene, g);
  assert.equal(g.out.length, 0);
});

// Plan 164 phase 7: under a quiet root a group of many children takes them in turns. Whatever moves there shows
// within four passes — the same pass once it's known to move — and what's added shows at once.

// a root of 16 groups, three boxes each with one on top; the sixth holds ten (a thin one in a thin one)
function town(sleeps: boolean) {
  const scene = new Scene();
  const root = new Group();
  scene.add(root);
  const geo = new BoxGeometry(1, 1, 1);
  const groups: Group[] = [];
  const all: Object3D[] = [];
  for (let i = 0; i < 16; i++) {
    const g = new Group();
    g.position.set(i * 3, 0, 0);
    root.add(g);
    groups.push(g);
    all.push(g);
    for (let j = 0; j < (i === 5 ? 10 : 3); j++) {
      const m = new Mesh(geo);
      // (odd groups low: under the floor of the gather's test)
      m.position.set(0, i % 2 ? -4 : 4, j * 2);
      g.add(m);
      const top = new Mesh(geo);
      top.position.set(0, 1, 0);
      m.add(top);
      all.push(m, top);
    }
  }
  if (sleeps) quiet(root);
  return { scene, root, groups, all };
}
type Town = ReturnType<typeof town>;
const leafOf = (w: Town, g: number, j: number) => w.groups[g].children[j].children[0];

test("a quiet part: its still children take turns, and what moves is looked into", () => {
  const lazy = town(true);
  const ref = town(false);
  const same = (what: string) => {
    for (const [k, o] of lazy.all.entries()) close(o, ref.all[k], `${what}, object ${k}`);
  };
  const frame = (move?: (w: Town) => void) => {
    move?.(lazy);
    move?.(ref);
    lazyMatrices(lazy.scene);
    ref.scene.updateMatrixWorld();
  };
  // not yet known still: every pass's move, that pass
  for (let i = 0; i < 10; i++) {
    frame((w) => leafOf(w, 2, 1).position.set(i, 0, 0));
    same(`fresh ${i}`);
  }
  // left to their turns: a move shows within three passes more — a leaf, a box in the thin group, a group itself
  const moves: ((w: Town, v: number) => void)[] = [
    (w, v) => leafOf(w, 3, 0).position.set(0, v, 0),
    (w, v) => w.groups[5].children[7].position.set(v, 0, 1),
    (w, v) => w.groups[9].position.set(v, v, v),
  ];
  for (const [n, move] of moves.entries()) {
    for (let i = 0; i < 40 + n; i++) frame();
    same(`still ${n}`);
    frame((w) => move(w, 7));
    let late = 0;
    const differs = () =>
      lazy.all.some((o, k) =>
        o.matrixWorld.elements.some((e, x) => Math.abs(e - ref.all[k].matrixWorld.elements[x]) > 1e-9),
      );
    while (differs()) {
      frame();
      assert.ok(++late <= 3, `move ${n} shown within three passes more`);
    }
    // …and from then the same pass
    for (let i = 0; i < 5; i++) {
      frame((w) => move(w, 8 + i));
      same(`move ${n} again ${i}`);
    }
  }
  // the root itself moved: everything, at once
  for (let i = 0; i < 40; i++) frame();
  frame((w) => w.root.position.set(-2, 0, 9));
  same("the root moved");
  // a thing added deep in a still group: its matrix that pass
  for (let i = 0; i < 40; i++) frame();
  frame((w) => {
    const m = new Mesh(new BoxGeometry(1, 1, 1));
    m.position.set(0.5, 0.25, 4);
    leafOf(w, 12, 2).add(m);
    w.all.push(m);
  });
  same("added");
  // one moved in from another group, into the thin one and into a plain one: at once too
  for (let i = 0; i < 40; i++) frame();
  frame((w) => w.groups[5].add(w.groups[14].children[1]));
  same("moved under the thin group");
  for (let i = 0; i < 40; i++) frame();
  frame((w) => w.groups[1].children[0].add(leafOf(w, 10, 2)));
  same("moved under a box");
});

test("a still child isn't looked into but on its turn", () => {
  const { scene, groups } = town(true);
  // a leaf's place changed with no one told, eight times, each after a long stillness: made within three passes
  // more — and not always on the first (it is left alone)
  let lateOnes = 0;
  for (let n = 0; n < 8; n++) {
    const leaf = groups[n + 6].children[1].children[0];
    for (let i = 0; i < 40 + n; i++) lazyMatrices(scene);
    const y = leaf.matrixWorld.elements[13];
    leaf.position.y += 5;
    lazyMatrices(scene);
    let late = 0;
    while (leaf.matrixWorld.elements[13] === y) {
      lazyMatrices(scene);
      assert.ok(++late <= 3, "within three passes more");
    }
    if (late) lateOnes++;
  }
  assert.ok(lateOnes >= 4, `left alone most passes (late ${lateOnes} of 8)`);
});

test("a quiet part gathers what a waking one does", () => {
  const a = { ...town(true), g: null as unknown as Gather };
  const b = { ...town(false), g: null as unknown as Gather };
  a.g = { root: a.root, below: -1, out: [] };
  b.g = { root: b.root, below: -1, out: [] };
  const frame = (move?: (w: Town) => void) => {
    move?.(a);
    move?.(b);
    for (const w of [a, b]) {
      w.g.out.length = 0;
      lazyMatrices(w.scene, w.g);
    }
  };
  const got = (w: typeof a) =>
    w.g.out
      .filter((x) => !(x instanceof Box3))
      .map((x) => w.all.indexOf(x as Mesh))
      .sort((x, y) => x - y)
      .join(",");
  for (let i = 0; i < 50; i++) {
    frame();
    assert.equal(got(a), got(b), `still, frame ${i}`);
  }
  assert.ok(got(a).length > 20);
  // a box of a high group sunk under the floor: gathered within four passes, and from then every pass
  frame((w) => w.groups[2].children[0].position.setY(-9));
  for (let i = 0; i < 3 && got(a) !== got(b); i++) frame();
  assert.equal(got(a), got(b));
  for (let i = 0; i < 50; i++) {
    frame();
    assert.equal(got(a), got(b), `after, frame ${i}`);
  }
  // a box of a low group hidden: out of the list that pass (its group gives the gather something: kept in hand)
  frame((w) => {
    w.groups[3].children[1].visible = false;
  });
  assert.equal(got(a), got(b));
  for (let i = 0; i < 8; i++) {
    frame();
    assert.equal(got(a), got(b), `hidden, frame ${i}`);
  }
});

test("what moved in a group of many, deep in a still child, is kept in hand once seen", () => {
  const { scene, groups } = town(true);
  // (a group of many under a child of few: looked into only on that child's turn)
  const inner = new Group();
  groups[2].add(inner);
  const leaves: Mesh[] = [];
  for (let j = 0; j < 10; j++) {
    const g = new Group();
    g.position.set(0, 0, j);
    inner.add(g);
    const m = new Mesh(new BoxGeometry(1, 1, 1));
    g.add(m);
    leaves.push(m);
  }
  for (let i = 0; i < 80; i++) lazyMatrices(scene);
  for (const m of leaves) {
    const late = () => {
      const y = m.matrixWorld.elements[13];
      m.position.y += 1;
      let n = 0;
      while (m.matrixWorld.elements[13] === y && n < 20) {
        lazyMatrices(scene);
        n++;
      }
      return n;
    };
    const first = late();
    assert.ok(first <= 4, `seen on its turn: ${first}`);
    assert.equal(late(), 1, "then every pass");
    assert.equal(late(), 1);
  }
});
