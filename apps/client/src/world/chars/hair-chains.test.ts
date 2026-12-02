// Plan 142 — long loose hair's chains: each chain's rest from a groom's cards; standing still they stay where the groom
// hung them; a sudden step leaves the ends behind, then they settle; never inside the body; held, no offsets at all.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Quaternion, Skeleton, Vector3 } from "three";
import { CHAIN_SEG, chainRest, guideLocks, HairChains } from "./hair-chains";

const N = 8;
// one lock behind the head: 3 cards side by side, hanging straight down 30 cm from where it leaves the head (y 1.6)
function groom(k = 0): BufferGeometry {
  const pos: number[] = [];
  const g: number[] = [];
  for (const dx of [-0.006, 0, 0.006])
    for (let s = 0; s <= 0.3001; s += 0.01) {
      pos.push(dx, 1.6 - s, -0.13);
      g.push(k / N, s, 0.5, 1);
    }
  // (and the scalp's part of it, on the head: s 0 — carried by the head alone)
  pos.push(0, 1.7, -0.08);
  g.push(0, 0, 0.5, 1);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("_groom", new Float32BufferAttribute(g, 4));
  return geo;
}

function person() {
  const root = new Group();
  const at: Record<string, [number, number, number, string | null]> = {
    hips: [0, 1.0, 0, null],
    spine: [0, 1.15, 0, "hips"],
    chest: [0, 1.3, 0, "spine"],
    neck: [0, 1.48, 0, "chest"],
    head: [0, 1.56, 0, "neck"],
    shoulderL: [0.18, 1.42, 0, "chest"],
    elbowL: [0.2, 1.13, 0, "shoulderL"],
    shoulderR: [-0.18, 1.42, 0, "chest"],
    elbowR: [-0.2, 1.13, 0, "shoulderR"],
  };
  const bones: Record<string, Bone> = {};
  for (const [name, [x, y, z, parent]] of Object.entries(at)) {
    const b = new Bone();
    b.name = name;
    const p = parent ? at[parent] : [0, 0, 0];
    b.position.set(x - p[0], y - p[1], z - p[2]);
    bones[name] = b;
    (parent ? bones[parent] : root).add(b);
  }
  root.updateMatrixWorld(true);
  const sk = new Skeleton(Object.values(bones));
  return { root, sk, head: bones.head };
}

function setUp(k = 0) {
  const r = chainRest(groom(k), N);
  assert.ok(r);
  const p = person();
  const hc = new HairChains(r);
  hc.bind(p.sk);
  return { r, hc, ...p };
}

function run(hc: HairChains, root: Group, secs: number, each?: (t: number) => void) {
  const dt = 1 / 60;
  for (let t = 0; t < secs; t += dt) {
    each?.(t);
    root.updateMatrixWorld(true);
    hc.step(dt, false, false, root);
  }
}

test("each chain's rest from its cards: chain 0 down the back, 30 cm in 6 cm steps; the others none", () => {
  const { r } = setUp();
  assert.equal(r.count[0], Math.round(0.3 / CHAIN_SEG) + 1);
  for (let k = 1; k < N; k++) assert.equal(r.count[k], 0);
  // (the root just under where it leaves the head; the end 30 cm down)
  assert.ok(Math.abs(r.rest[1] - 1.6) < 0.02, `root at ${r.rest[1]}`);
  const end = (r.count[0] - 1) * 3;
  assert.ok(Math.abs(r.rest[end + 1] - 1.3) < 0.01, `end at ${r.rest[end + 1]}`);
});

test("standing still it stays as the groom hung it", () => {
  const { hc, root } = setUp();
  run(hc, root, 3);
  const tip = hc.at(0, hc.points(0) - 1, new Vector3());
  assert.ok(Math.abs(tip.y - 1.3) < 0.015 && Math.abs(tip.z + 0.13) < 0.015, `tip at ${tip.toArray()}`);
});

test("a sudden step forward leaves its end behind, and it settles back", () => {
  const { hc, root } = setUp();
  run(hc, root, 1);
  let behind = 0;
  run(hc, root, 0.3, (t) => {
    root.position.z = (t / 0.3) * 1.2;
    const tip = hc.at(0, hc.points(0) - 1, new Vector3());
    behind = Math.max(behind, root.position.z - 0.13 - tip.z);
  });
  assert.ok(behind > 0.04, `the end trailed ${behind.toFixed(3)} m`);
  run(hc, root, 4);
  const tip = hc.at(0, hc.points(0) - 1, new Vector3());
  assert.ok(Math.abs(tip.z - (root.position.z - 0.13)) < 0.02, `settled at ${tip.z} (root ${root.position.z})`);
});

test("leaning far back, it hangs off the head or rests on the body, never in it", () => {
  const { hc, root } = setUp();
  run(hc, root, 1);
  // (the whole body tipped 70° back: the hair falls from the head, onto the back's capsules or past them)
  run(hc, root, 3, () => root.rotation.set(-1.2, 0, 0));
  root.updateMatrixWorld(true);
  const a = new Vector3(0, 1.4, 0).applyMatrix4(root.matrixWorld);
  const b = new Vector3(0, 1.1, 0).applyMatrix4(root.matrixWorld);
  const ab = b.clone().sub(a);
  for (let j = 1; j < hc.points(0); j++) {
    const q = hc.at(0, j, new Vector3());
    assert.ok(Number.isFinite(q.x + q.y + q.z));
    // (no nearer the trunk's line than its capsules: 10 cm)
    const t = Math.max(0, Math.min(1, q.clone().sub(a).dot(ab) / ab.lengthSq()));
    const d = q.distanceTo(a.clone().addScaledVector(ab, t));
    assert.ok(d > 0.095, `point ${j} ${d.toFixed(3)} m from the trunk's line`);
  }
});

test("held: no offsets at all", () => {
  const { hc, root } = setUp();
  run(hc, root, 0.5, (t) => {
    root.position.x = t;
  });
  root.updateMatrixWorld(true);
  hc.step(1 / 60, true, false, root);
  const d = hc.tex.image.data as Float32Array;
  assert.ok(d.every((v) => v === 0));
});

test("a lock on a later chain (the first empty, as the face's): running on, it still trails — never started over", () => {
  const { hc, root } = setUp(3);
  run(hc, root, 1);
  let behind = 0;
  // (2 m at a run: past the 0.6 m a start-over is taken for)
  run(hc, root, 0.6, (t) => {
    root.position.z = (t / 0.6) * 2;
    if (root.position.z > 1) {
      const tip = hc.at(3, hc.points(3) - 1, new Vector3());
      behind = Math.max(behind, root.position.z - 0.13 - tip.z);
    }
  });
  assert.ok(behind > 0.04, `the end trailed ${behind.toFixed(3)} m once a metre on`);
});

test("a quick turn round (180° in 0.3 s): the ends swing out, never near the head's height", () => {
  const { hc, root } = setUp();
  run(hc, root, 1);
  let top = -1;
  let moved = 0;
  run(hc, root, 1.2, (t) => {
    root.rotation.y = Math.min(1, t / 0.3) * Math.PI;
    root.updateMatrixWorld(true);
    const tip = hc.at(0, hc.points(0) - 1, new Vector3());
    top = Math.max(top, tip.y);
    const carried = new Vector3(0, 1.3, -0.13).applyMatrix4(root.matrixWorld);
    moved = Math.max(moved, tip.distanceTo(carried));
  });
  assert.ok(moved > 0.03, `it swung ${moved.toFixed(3)} m`);
  // (whipped round, real hair flies out — not past ~60°: its end under half its length below the root)
  assert.ok(top < 1.46, `the end rose to ${top.toFixed(3)} m (its root at 1.6)`);
});

test("running then a quarter turn (the user's, 12-01: the hair went side to side, a flag): across the body it swings out little and settles", () => {
  const { hc, root } = setUp();
  run(hc, root, 1);
  let z = 0;
  let x = 0;
  let yaw = 0;
  let worst = 0;
  const across = (t: number) => {
    const tip = hc.at(0, hc.points(0) - 1, new Vector3());
    const carried = new Vector3(0, 1.3, -0.13).applyMatrix4(root.matrixWorld);
    const side = new Vector3(1, 0, 0).applyQuaternion(root.quaternion);
    const o = Math.abs(tip.sub(carried).dot(side));
    if (t !== undefined) worst = Math.max(worst, o);
    return o;
  };
  run(hc, root, 2.2, (t) => {
    yaw = t < 1 ? 0 : Math.min(1, (t - 1) / 0.4) * (Math.PI / 2);
    root.rotation.y = yaw;
    x += Math.sin(yaw) * 4 * (1 / 60);
    z += Math.cos(yaw) * 4 * (1 / 60);
    root.position.set(x, 0, z);
    root.updateMatrixWorld(true);
    across(t);
  });
  // (its end ~30 cm down: across the body no more than a fifth of that, and back within a second)
  assert.ok(worst < 0.075, `it swung ${worst.toFixed(3)} m across`);
  assert.ok(across(Number.NaN) < 0.02, `still ${across(Number.NaN).toFixed(3)} m across after the turn`);
});

test("a lock thrown and folded (the running arms threw a front lock over the shoulder): standing, it falls back to its hang, its cards never turned past 55°", () => {
  const { r, hc, root } = setUp();
  run(hc, root, 1);
  // (its lower half flung up and forward, folded over)
  const h = hc as unknown as { x: Float32Array; p: Float32Array };
  const c = hc.points(0);
  for (let j = Math.floor(c / 2); j < c; j++) {
    const i = j * 3;
    h.x[i + 1] += 0.04 * (j - c / 2) + 0.1;
    h.x[i + 2] += 0.2;
    h.p.set(h.x.subarray(i, i + 3), i);
  }
  let most = 0;
  run(hc, root, 2.5, () => {
    const D = hc.tex.image.data as Float32Array;
    for (let j = 0; j < r.m; j++) most = Math.max(most, 2 * Math.acos(Math.min(1, Math.abs(D[(3 * j + 2) * 4 + 3]))));
  });
  const end = hc.at(0, c - 1, new Vector3());
  const rest = new Vector3(r.rest[(c - 1) * 3], r.rest[(c - 1) * 3 + 1], r.rest[(c - 1) * 3 + 2]).applyMatrix4(
    root.matrixWorld,
  );
  assert.ok(end.distanceTo(rest) < 0.03, `its end ${end.distanceTo(rest).toFixed(3)} m from its hang`);
  assert.ok(most <= (55 * Math.PI) / 180 + 1e-3, `its cards turned ${((most * 180) / Math.PI).toFixed(0)}°`);
});

// (long hair round the head: cards from a ring 10 cm round, straight down `len` m — on the guides, as a long groom)
function ring(len: number) {
  const pos: number[] = [];
  const g: number[] = [];
  const index: number[] = [];
  for (let d = -150; d <= 150; d += 15) {
    const th = (d * Math.PI) / 180;
    const base = pos.length / 3;
    const n = Math.round(len / 0.01);
    for (let q = 0; q <= n; q++) {
      const s = q * 0.01;
      // (out over the shoulders and the back, as it falls)
      const out = 0.1 + Math.min(0.06, s * 0.3);
      for (const dx of [-0.005, 0.005]) {
        pos.push(out * Math.sin(th) + dx, 1.6 - s, -out * Math.cos(th));
        g.push(0, s, 0.5, 1);
      }
      if (q > 0) {
        const a = base + (q - 1) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("_groom", new Float32BufferAttribute(g, 4));
  geo.setIndex(index);
  const K = guideLocks(geo);
  const r = chainRest(geo, K, true);
  assert.ok(r);
  return r;
}

test("long hair standing, swaying a little, frames uneven (10–25 ms — the user's, 12-01: in the office it never stopped moving): it hangs still", () => {
  const r = ring(0.6);
  const { root, sk } = person();
  const hc = new HairChains(r);
  hc.bind(sk);
  const head = sk.bones.find((b) => b.name === "head") as Bone;
  run(hc, root, 2);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const was = new Float32Array(r.n * r.m * 3);
  const now = new Vector3();
  const rest = new Vector3();
  let moved = 0;
  let pts = 0;
  for (let t = 0; t < 4; ) {
    const dt = 0.01 + 0.015 * rnd();
    t += dt;
    root.position.x = 0.008 * Math.sin(t * 0.7);
    head.rotation.y = 0.03 * Math.sin(t * 0.4);
    root.updateMatrixWorld(true);
    hc.step(dt, false, false, root);
    // (each point against where the head carries it, frame to frame)
    for (let k = 0; k < r.n; k++)
      for (let j = 1; j < hc.points(k); j++) {
        const i = (k * r.m + j) * 3;
        rest.set(r.rest[i], r.rest[i + 1], r.rest[i + 2]).applyMatrix4(root.matrixWorld);
        hc.at(k, j, now).sub(rest);
        if (t > 1) {
          moved += Math.hypot(now.x - was[i], now.y - was[i + 1], now.z - was[i + 2]);
          pts++;
        }
        was[i] = now.x;
        was[i + 1] = now.y;
        was[i + 2] = now.z;
      }
  }
  assert.ok(moved / pts < 0.0008, `its points moved ${((moved / pts) * 1000).toFixed(2)} mm a frame`);
});

test("sprinting on (6 m/s): it streams back a little, not out level", () => {
  const { hc, root } = setUp();
  run(hc, root, 1);
  run(hc, root, 2, (t) => {
    root.position.z = t * 6;
  });
  const tip = hc.at(0, hc.points(0) - 1, new Vector3());
  const back = root.position.z - 0.13 - tip.z;
  assert.ok(back < 0.15, `streamed ${back.toFixed(3)} m back`);
  assert.ok(tip.y < 1.36, `the end at ${tip.y.toFixed(3)} m`);
});

test("running (a stride's bob, the trunk leant on, the head up): the ends swing free off the back, not riding with it", () => {
  const { hc, root, sk } = setUp();
  const spine = sk.bones.find((b) => b.name === "spine") as Bone;
  const head = sk.bones.find((b) => b.name === "head") as Bone;
  run(hc, root, 1);
  let swing = 0,
    gap = 0;
  run(hc, root, 3, (t) => {
    const lean = Math.min(1, t / 0.4) * 0.3;
    spine.rotation.x = lean;
    head.rotation.x = -lean * 0.8;
    root.position.z = t * 4;
    root.position.y = 0.04 * Math.abs(Math.sin(Math.PI * 2.8 * t));
    if (t > 1) {
      root.updateMatrixWorld(true);
      const tip = hc.at(0, hc.points(0) - 1, new Vector3());
      const carried = new Vector3(0, 1.3, -0.13).applyMatrix4(
        head.matrixWorld.clone().multiply(sk.boneInverses[sk.bones.indexOf(head)]),
      );
      swing = Math.max(swing, tip.distanceTo(carried));
      // (how far behind the leant back: the trunk's line at the tip's height)
      const back = new Vector3(0, 1.15, -0.1).applyMatrix4(
        spine.matrixWorld.clone().multiply(sk.boneInverses[sk.bones.indexOf(spine)]),
      );
      gap = Math.max(gap, back.z - tip.z);
    }
  });
  // (before: drawn to its combed rest all the way down, the end rode 5 cm off the back and 2 cm from where the head
  // carried it — a shell on the back)
  assert.ok(swing > 0.06, `the end swung ${swing.toFixed(3)} m from where the head carries it`);
  assert.ok(gap > 0.075, `the end hung ${gap.toFixed(3)} m off the leant back`);
  // (and stopped dead: it swings on and settles — bent, never folded back on itself, a hook at its end)
  let worst = 0;
  run(hc, root, 1.5, () => {
    for (let j = 1; j + 1 < hc.points(0); j++) {
      const a = hc.at(0, j - 1, new Vector3()),
        b = hc.at(0, j, new Vector3()),
        c = hc.at(0, j + 1, new Vector3());
      worst = Math.max(worst, b.clone().sub(a).angleTo(c.clone().sub(b)));
    }
  });
  assert.ok(worst < 1.05, `bent ${((worst * 180) / Math.PI).toFixed(0)}° between two segments`);
});

test("few bones: cards round the body on guides from the front left to the front right; a card falling before the shoulder among the front's, one behind among the back's; each card whole at one place", () => {
  const pos: number[] = [];
  const g: number[] = [];
  const index: number[] = [];
  // (a card from (x, 1.6, z) down 40 cm, its way to dz at the bottom — its groom chain all the same: the groom's
  // places don't matter any more)
  const card = (x: number, z: number, dz: number) => {
    const base = pos.length / 3;
    for (let r = 0; r <= 40; r++) {
      const s = r * 0.01;
      const zz = z + (s < 0.12 ? 0 : dz * Math.min(1, (s - 0.12) / 0.12));
      for (const dx of [-0.005, 0.005]) {
        pos.push(x + dx, 1.6 - s, zz);
        g.push(2 / N, s, 0.5, 1);
      }
      if (r > 0) {
        const a = base + (r - 1) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    return base;
  };
  // (round the body, straight down: 0 behind, ±150° by the face)
  for (let d = -150; d <= 150; d += 30) {
    const th = (d * Math.PI) / 180;
    card(0.1 * Math.sin(th), -0.1 * Math.cos(th), 0);
  }
  // (at the right side two that part: one before the shoulder, one behind)
  const front = card(0.15, 0, 0.15);
  const back = card(0.15, 0, -0.15);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("_groom", new Float32BufferAttribute(g, 4));
  geo.setIndex(index);
  const K = guideLocks(geo, 9);
  assert.equal(K, 9);
  const R = geo.getAttribute("_groom");
  // each card whole at one place
  for (let c = 0; c < pos.length / 3 / 82; c++) {
    const r0 = R.getX(c * 82 + 2);
    for (let v = 2; v < 82; v++) assert.ok(Math.abs(R.getX(c * 82 + v) - r0) < 1e-6, `card ${c} at one place`);
  }
  // round in order: behind (0°) in the middle of the ring, the front's at its ends
  const at = (base: number) => R.getX(base + 40) * K;
  assert.ok(Math.abs(at(5 * 82) - 4) < 1, `behind at ${at(5 * 82).toFixed(2)} of 0–8`);
  // the parting two: the front one further round toward the front's end than the one behind, a guide and more apart
  assert.ok(at(front) - at(back) > 1, `front ${at(front).toFixed(2)}, behind ${at(back).toFixed(2)}`);
  const r = chainRest(geo, K, true);
  assert.ok(r?.ring);
  for (let k = 0; k < K; k++) assert.ok(r.count[k] >= 2, `guide ${k} has points`);
});

test("each point's lock turned with it: its rest's way turned by the texture's turn is its way now", () => {
  const { r, hc, root } = setUp();
  run(hc, root, 1);
  // (tipped far back: the hair falls off the line it was combed in)
  run(hc, root, 3, () => root.rotation.set(-1.2, 0, 0));
  root.updateMatrixWorld(true);
  const D = hc.tex.image.data as Float32Array;
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  // (past where the turn eases in by the root: 24 cm down)
  const j = 4;
  const o = 3 * j * 4;
  const q = new Quaternion(D[o + 8], D[o + 9], D[o + 10], D[o + 11]);
  const at = (i: number) => new Vector3(r.rest[i * 3], r.rest[i * 3 + 1], r.rest[i * 3 + 2]);
  const was = at(j + 1)
    .sub(at(j - 1))
    .normalize()
    .applyQuaternion(q);
  const now = hc
    .at(0, j + 1, new Vector3())
    .applyMatrix4(inv)
    .sub(hc.at(0, j - 1, new Vector3()).applyMatrix4(inv))
    .normalize();
  assert.ok(was.angleTo(now) < 0.02, `off by ${was.angleTo(now).toFixed(3)} rad`);
  // (and it did turn: the test means something)
  assert.ok(
    at(j + 1)
      .sub(at(j - 1))
      .normalize()
      .angleTo(now) > 0.3,
  );
});
