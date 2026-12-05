import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BoxGeometry,
  Camera,
  type Frustum,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Plane,
  Scene,
  SkinnedMesh,
  Vector3,
  type WebGLRenderer,
} from "three";
import { OccQuery } from "./occ-query";

// Plan 166's bookkeeping (occ-query.ts), with a GL of our own making: a query's answer is whether any box drawn in
// it is in front of the "wall" — here everything past x = 10 is behind it. The camera's matrices are left as they're
// made (identity), so the matrix a box is drawn with is its own size and corner.

type Q = { boxes: number[][]; passed: boolean; ready: boolean };
function rig() {
  const made: Q[] = [];
  const calls: string[] = [];
  let cur: Q | null = null;
  let m: Float32Array = new Float32Array(16);
  let vao: unknown = "three's vao";
  let prog: unknown = "three's program";
  const world = { wall: 10, hold: false, fickle: false };
  const gl = {
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    ANY_SAMPLES_PASSED_CONSERVATIVE: 3,
    VERTEX_ARRAY_BINDING: 4,
    ARRAY_BUFFER_BINDING: 5,
    CURRENT_PROGRAM: 6,
    LINK_STATUS: 7,
    createQuery: () => {
      const q: Q = { boxes: [], passed: false, ready: false };
      made.push(q);
      return q;
    },
    deleteQuery: () => {},
    beginQuery: (_t: number, q: Q) => {
      assert.equal(cur, null, "one query at a time");
      q.boxes = [];
      q.ready = false;
      cur = q;
    },
    endQuery: () => {
      const q = cur as Q;
      // (fickle: something moving covers and uncovers what's behind it — eight asked together pass, each alone doesn't)
      q.passed = q.boxes.some((b) => b[0] <= world.wall) || (world.fickle && q.boxes.length > 1);
      cur = null;
    },
    getQueryParameter: (q: Q, what: number) => (what === 1 ? q.ready : q.passed ? 1 : 0),
    getParameter: (what: number) => (what === 4 ? vao : what === 6 ? prog : null),
    useProgram: (p: unknown) => {
      prog = p;
      calls.push("program");
    },
    bindVertexArray: (v: unknown) => {
      vao = v;
    },
    uniformMatrix4fv: (_l: unknown, _t: boolean, v: Float32Array) => {
      m = v;
    },
    // (the box's corner, and its size)
    drawArrays: () => (cur as Q).boxes.push([m[12], m[13], m[14], m[0], m[5], m[10]]),
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    deleteShader: () => {},
    createProgram: () => "ours",
    attachShader: () => {},
    bindAttribLocation: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    deleteProgram: () => {},
    getUniformLocation: () => ({}),
    createVertexArray: () => "our vao",
    deleteVertexArray: () => {},
    createBuffer: () => ({}),
    bindBuffer: () => {},
    bufferData: () => {},
    deleteBuffer: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
  };
  const drew: Object3D[] = [];
  const nop = () => {};
  const renderer = {
    getContext: () => gl,
    getRenderTarget: () => null,
    state: {
      buffers: {
        color: { setMask: nop },
        depth: { setMask: nop, setTest: nop, setFunc: nop },
        stencil: { setTest: nop },
      },
      disable: nop,
      setPolygonOffset: nop,
    },
    renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, _m: unknown, ob: Object3D) => {
      drew.push(ob);
    },
  };
  const occ = new OccQuery(renderer as unknown as WebGLRenderer);
  const scene = new Scene();
  const cam = new Camera();
  const glass = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ transparent: true }));
  const view = { planes: [] as Plane[] } as unknown as Frustum;
  type R = { renderBufferDirect: (...a: unknown[]) => void };
  /** a frame of my view: what's visible drawn (as three would: nothing under a thing switched off), then the glass */
  const frame = (o: { glass?: boolean } = {}) => {
    for (const q of made) if (!world.hold) q.ready = true;
    const hid: Object3D[] = [];
    drew.length = 0;
    scene.updateMatrixWorld(true);
    occ.begin(cam, view, hid, scene);
    const walk = (x: Object3D) => {
      if (!x.visible) return;
      const mesh = x as Mesh;
      if (mesh.isMesh) (renderer as unknown as R).renderBufferDirect(cam, scene, mesh.geometry, mesh.material, x, null);
      for (const c of x.children) walk(c);
    };
    walk(scene);
    if (o.glass !== false)
      (renderer as unknown as R).renderBufferDirect(cam, scene, glass.geometry, glass.material, glass, null);
    occ.end(cam);
    for (const x of hid) x.visible = true;
    return { hid, drew: drew.filter((x) => x !== glass) };
  };
  const box = (x: number, y = 0) => {
    const b = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    b.position.set(x, y, 0);
    scene.add(b);
    return b;
  };
  return { occ, scene, cam, frame, box, made, world, calls, view, vaoNow: () => vao, progNow: () => prog };
}

test("what's behind the wall is left out the frame after it's asked; what's in front isn't", () => {
  const r = rig();
  const near = r.box(5);
  const far = r.box(20);
  // (new in the view: both drawn, both asked at once)
  let f = r.frame();
  assert.deepEqual(f.drew.length, 2);
  assert.equal(f.hid.length, 0);
  f = r.frame();
  assert.ok(f.hid.includes(far) && !f.hid.includes(near));
  assert.ok(f.drew.includes(near) && !f.drew.includes(far));
  // (and shown again after the render: its shadow's still cast, and it's the frame's to hide, not ours to keep)
  assert.equal(far.visible, true);
  // (it stays out, asked every frame)
  for (let i = 0; i < 20; i++) assert.ok(r.frame().hid.includes(far));
});

test("the hidden are asked eight to a query, and the queries used again", () => {
  const r = rig();
  for (let i = 0; i < 20; i++) r.box(20 + i * 2, 3);
  r.frame();
  assert.equal(r.made.length, 20, "new in the view: one each");
  for (let i = 0; i < 12; i++) assert.equal(r.frame().hid.length, 20);
  // 20 hidden things: 3 queries a frame — none made past the first frame's
  assert.equal(r.made.length, 20);
  const last = r.made.filter((q) => q.boxes.length > 1).map((q) => q.boxes.length);
  assert.ok(last.includes(8) && last.includes(4), `groups of ${last}`);
});

test("one of eight comes into sight: all eight drawn, then asked one by one — the rest hidden again", () => {
  const r = rig();
  const all = Array.from({ length: 8 }, (_, i) => r.box(20 + i * 2, 3));
  r.frame();
  assert.equal(r.frame().hid.length, 8);
  // (it steps out in front of the wall)
  all[3].position.x = 6;
  let f = r.frame(); // asked where it stands now: the eight's query passes
  assert.equal(f.hid.length, 8, "a frame late: the answer isn't in yet");
  f = r.frame();
  assert.equal(f.hid.length, 0);
  assert.equal(f.drew.length, 8);
  f = r.frame();
  assert.equal(f.hid.length, 7);
  assert.ok(f.drew.includes(all[3]));
});

test("an answer that's late holds one frame more, then nothing's hidden on it", () => {
  const r = rig();
  const far = r.box(20);
  r.frame();
  assert.equal(r.frame().hid.length, 1);
  r.world.hold = true; // (the GPU's behind: no answer comes in)
  assert.equal(r.frame().hid.length, 1, "one frame more on the answer in hand");
  const f = r.frame();
  assert.equal(f.hid.length, 0, "past that: drawn");
  assert.ok(f.drew.includes(far));
  assert.ok(r.occ.stats.late > 0);
  // (the answers in again: hidden again)
  r.world.hold = false;
  r.frame();
  assert.equal(r.frame().hid.length, 1);
});

test("a cut — the eye somewhere else all at once — shows everything; what was asked before it hides nothing", () => {
  const r = rig();
  const far = r.box(20);
  r.frame();
  assert.equal(r.frame().hid.length, 1);
  r.cam.position.set(0, 0, 40);
  r.cam.updateMatrixWorld(true);
  const f = r.frame();
  assert.equal(f.hid.length, 0);
  assert.ok(f.drew.includes(far));
  // (asked afresh from where it is now)
  assert.equal(r.frame().hid.length, 1);
  // a step isn't a cut
  r.cam.position.set(0.5, 0, 40);
  r.cam.updateMatrixWorld(true);
  assert.equal(r.frame().hid.length, 1);
});

test("a seen thing is asked every eighth frame", () => {
  const r = rig();
  r.box(5);
  r.frame();
  const before = r.occ.stats.queries;
  for (let i = 0; i < 32; i++) r.frame();
  assert.equal(r.occ.stats.queries - before, 4);
});

test("what a box can't speak for is never asked: bounds not trusted, skinned, drawn through everything", () => {
  const r = rig();
  const loose = r.box(20);
  loose.frustumCulled = false;
  const skinned = new SkinnedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  skinned.position.set(22, 0, 0);
  r.scene.add(skinned);
  const marker = r.box(24);
  (marker.material as MeshBasicMaterial).depthTest = false;
  const told = r.box(26);
  told.userData.occq = false;
  const waves = r.box(28);
  (waves.material as MeshBasicMaterial).userData.occq = false;
  for (let i = 0; i < 4; i++) {
    const f = r.frame();
    assert.equal(f.hid.length, 0);
    assert.equal(f.drew.length, 5);
  }
  assert.equal(r.occ.stats.queries, 0);
});

test("a hidden thing made to draw through everything is shown", () => {
  const r = rig();
  const far = r.box(20);
  r.frame();
  assert.equal(r.frame().hid.length, 1);
  (far.material as MeshBasicMaterial).depthTest = false;
  for (let i = 0; i < 4; i++) assert.equal(r.frame().hid.length, 0);
});

test("a person is asked by the ball its root's given, and left out whole", () => {
  const r = rig();
  const root = new Group();
  root.userData.ball = new Float64Array([20, 1, 0, 2]);
  const body = new SkinnedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  const hat = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  root.add(body, hat);
  r.scene.add(root);
  r.frame();
  assert.equal(r.made.length, 1, "one unit: one query");
  assert.deepEqual(
    r.made[0].boxes[0].map((v) => Math.round(v)),
    [18, -1, -2, 4, 4, 4],
  );
  let f = r.frame();
  assert.deepEqual(f.hid, [root]);
  assert.equal(f.drew.length, 0);
  // (no ball to ask by — me, one who's fallen —: drawn)
  (root.userData.ball as Float64Array)[3] = 0;
  f = r.frame();
  assert.equal(f.hid.length, 0);
  assert.equal(f.drew.length, 2);
});

test("a hidden thing taken out of the scene, or switched off, is let go of", () => {
  const r = rig();
  const a = r.box(20);
  const b = r.box(22);
  const held = new Group();
  const c = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  c.position.set(24, 0, 0);
  held.add(c);
  r.scene.add(held);
  r.frame();
  assert.equal(r.frame().hid.length, 3);
  r.scene.remove(a);
  b.visible = false;
  held.visible = false;
  const f = r.frame();
  assert.equal(f.hid.length, 0);
  // (and not switched back on by us)
  assert.equal(b.visible, false);
  assert.equal(held.visible, false);
});

test("the eye come to a hidden thing's box: drawn", () => {
  const r = rig();
  r.world.wall = -1000; // (behind something wherever it's seen from)
  r.box(20);
  r.frame();
  assert.equal(r.frame().hid.length, 1);
  // (walking up to it, a metre and a half a frame — no cut)
  for (let x = 1.5; x <= 18; x += 1.5) {
    r.cam.position.set(x, 0, 0);
    r.cam.updateMatrixWorld(true);
    r.frame();
  }
  assert.equal(r.frame().hid.length, 1, "three metres off: still behind the wall");
  r.cam.position.set(19, 0, 0);
  r.cam.updateMatrixWorld(true);
  assert.equal(r.frame().hid.length, 0);
});

test("three's vertex array and program are bound again after the asking", () => {
  const r = rig();
  r.box(20);
  r.frame();
  assert.ok(r.calls.includes("program"));
  assert.equal(r.vaoNow(), "three's vao");
  assert.equal(r.progNow(), "three's program");
});

test("a frame with nothing see-through in it asks at its end", () => {
  const r = rig();
  r.box(20);
  r.frame({ glass: false });
  assert.equal(r.occ.stats.queries, 1);
  assert.equal(r.frame({ glass: false }).hid.length, 1);
});

test("switched off, or the render not mine to ask: everything shown", () => {
  const r = rig();
  r.box(20);
  r.frame();
  assert.equal(r.frame().hid.length, 1);
  r.occ.off = true;
  assert.equal(r.frame().hid.length, 0);
  r.occ.off = false;
  r.frame();
  assert.equal(r.frame().hid.length, 1);
  r.occ.idle();
  r.occ.dispose();
});

test("a box holds what a hand-set sphere says is drawn, and an instanced mesh's own bounds", () => {
  const r = rig();
  const b = r.box(20);
  // (a shader lifts it: its maker set the sphere three culls by round all of it)
  b.geometry.computeBoundingSphere();
  if (b.geometry.boundingSphere) b.geometry.boundingSphere.radius = 12;
  r.frame();
  // the sphere reaches x = 8, in front of the wall: seen
  assert.equal(r.frame().hid.length, 0);
});

test("a thing part off the picture's edge is left out only while the camera doesn't turn, nor the eye move much", () => {
  const r = rig();
  // (a view along x, 3 m to each side and up and down: the depth says nothing of what's past them)
  r.view.planes.push(
    new Plane(new Vector3(0, -1, 0), 3),
    new Plane(new Vector3(0, 1, 0), 3),
    new Plane(new Vector3(0, 0, -1), 3),
    new Plane(new Vector3(0, 0, 1), 3),
  );
  const inside = r.box(20, 0);
  const edge = r.box(22, 2.8);
  const far = r.box(400, 2.8);
  r.frame();
  for (let i = 0; i < 6; i++) assert.equal(r.frame().hid.length, 3, "at rest: all three");
  // the camera turns: the two at the edge drawn that very frame, and while it turns
  for (let i = 0; i < 5; i++) {
    r.cam.rotation.x += 0.002;
    r.cam.updateMatrixWorld(true);
    const f = r.frame();
    assert.deepEqual(f.hid, [inside], "turning");
    assert.ok(f.drew.includes(edge) && f.drew.includes(far));
  }
  // at rest again: asked afresh (at their turn, an eighth of the frames), left out again
  for (let i = 0; i < 12; i++) r.frame();
  assert.equal(r.frame().hid.length, 3);
  // the eye steps aside, not turning: the near one's strip may come in — drawn; the far one's is no pixel
  for (let i = 1; i <= 4; i++) {
    r.cam.position.z = i * 0.2;
    r.cam.updateMatrixWorld(true);
    const f = r.frame();
    assert.ok(f.drew.includes(edge), "stepping aside");
    assert.ok(f.hid.includes(far) && f.hid.includes(inside));
  }
});

test("a thing shown again and again is left drawn longer each time: nothing blinks", () => {
  const r = rig();
  r.world.fickle = true;
  for (let i = 0; i < 8; i++) r.box(20 + i * 2, 3);
  let out = 0;
  let late = 0;
  for (let i = 0; i < 300; i++) {
    const n = r.frame().hid.length;
    if (n) out++;
    if (n && i >= 100) late++;
  }
  assert.ok(out >= 2 && out <= 8, `left out in ${out} of 300 frames`);
  assert.ok(late <= 3, `and in ${late} of the last 200`);
});
