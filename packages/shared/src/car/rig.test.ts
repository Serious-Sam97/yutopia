import assert from "node:assert/strict";
import { test } from "node:test";
import { JoltCarWorld } from "./jolt-world.ts";
import { LORRY } from "./specs.ts";
import { type CarWorld, type Controls, HELPS, type Helps, setEngine } from "./state.ts";
import { fifthWheel, RIG, TRAILER, trailerAngles, trailerPlace, trailerQuat } from "./trailer.ts";
import { flatWorld } from "./world.ts";

// The lorry and its trailer on Jolt (docs/plan/158-the-lorry.md, F3a/F4a/F5a): the trailer its own body on its own
// wheels, its kingpin locked in the fifth wheel — what comes of it is Jolt's. Each test its own world, stepped as the
// game steps its own.

const NONE: Controls = { up: 0, down: 0, steer: 0, hand: 0, digital: true };
const C = (o: Partial<Controls>): Controls => ({ ...NONE, ...o });
const DEG = Math.PI / 180;
/** no aids: no ABS, no traction or stability aid (the gearbox still its own) */
const RAW: Helps = { ...HELPS, abs: false, tcs: false, esc: false, steer: false, counter: 0 };
const kmh = (d: { s: { v: { x: number; z: number } } }) => Math.hypot(d.s.v.x, d.s.v.z) * 3.6;
/** its up's height (1 upright) */
const rotateUp = (q: { x: number; y: number; z: number; w: number }) => 1 - 2 * (q.x * q.x + q.z * q.z);

async function rig(load = 0, cw: CarWorld = flatWorld("asphalt"), a = 0) {
  const w = await JoltCarWorld.create(cw);
  const d = w.addRig(LORRY, 0, 0, a, 0, load);
  setEngine(d.s, true);
  d.s.temp = 0.55;
  w.run(NONE, 1);
  const t = d.trailer;
  assert.ok(t, "hitched");
  const angles = () => trailerAngles(d.s.q, t.st.q);
  return { w, d, t, angles };
}
function upTo(w: JoltCarWorld, d: { s: { v: { x: number; z: number } } }, to: number, helps: Helps = HELPS) {
  w.run(C({ up: 1 }), 60, helps, () => kmh(d) >= to);
}

test("hitched, it settles: the kingpin in the jaws, its four wheels down, level; loaded, the tractor's back not bottomed", async () => {
  for (const load of [0, RIG.most]) {
    const { w, d, t, angles } = await rig(load);
    const k = t.kingpin();
    const f = fifthWheel(LORRY, d.s);
    assert.ok(Math.hypot(k[0] - f[0], k[1] - f[1], k[2] - f[2]) < 0.01, "kingpin in the fifth wheel");
    assert.ok(
      t.st.wheels.every((x) => x.contact),
      "its wheels on the ground",
    );
    assert.ok(Math.abs(angles().pitch) < 1.5 * DEG, `level (${(angles().pitch / DEG).toFixed(2)}°)`);
    assert.ok(Math.abs(angles().rel) < 0.5 * DEG, "straight behind");
    // (the back springs not on their stops under the kingpin)
    for (const i of [2, 3]) assert.ok(d.read.wheels[i].len > 0.05, `tractor back spring ${d.read.wheels[i].len}`);
    w.dispose();
  }
});

test("pulled straight it follows straight; pulled round a corner it cuts inside and swings back after", async () => {
  const { w, d, angles } = await rig(0);
  upTo(w, d, 30);
  assert.ok(Math.abs(angles().rel) < 1 * DEG, "straight behind at speed");
  // (a right turn at a walking pace's few times)
  w.run(C({ up: 0.25, steer: 0.35 }), 8);
  const turned = angles().rel;
  assert.ok(Math.abs(turned) > 15 * DEG && Math.abs(turned) < RIG.yaw, `swung ${(turned / DEG).toFixed(1)}°`);
  w.run(C({ up: 0.3 }), 14);
  assert.ok(Math.abs(angles().rel) < 4 * DEG, `straight again (${(angles().rel / DEG).toFixed(1)}°)`);
  w.dispose();
});

test("a load is weight: slower to 50, longer to stop", async () => {
  const time: number[] = [];
  const dist: number[] = [];
  for (const load of [0, RIG.most]) {
    const { w, d } = await rig(load);
    let t0 = 0;
    w.run(C({ up: 1 }), 80, HELPS, (_s, t) => {
      t0 = t;
      return kmh(d) >= 50;
    });
    time.push(t0);
    const x0 = d.s.p.x;
    w.run(C({ down: 1 }), 30, HELPS, () => kmh(d) < 0.5);
    dist.push(d.s.p.x - x0);
    w.dispose();
  }
  assert.ok(time[1] > time[0] * 1.3, `to 50: ${time.map((x) => x.toFixed(1))}`);
  assert.ok(dist[1] > dist[0], `stopping: ${dist.map((x) => x.toFixed(1))}`);
  // (the empty rig from 50 km/h in a lorry's distance: 14–40 m)
  assert.ok(dist[0] > 14 && dist[0] < 40, `empty from 50: ${dist[0].toFixed(1)} m`);
});

test("braked hard in a straight line on asphalt: it stops straight, the trailer behind it", async () => {
  const { w, d, angles } = await rig(RIG.most);
  upTo(w, d, 60);
  let most = 0;
  w.run(C({ down: 1 }), 30, HELPS, () => {
    most = Math.max(most, Math.abs(angles().rel));
    return kmh(d) < 0.5;
  });
  assert.ok(most < 3 * DEG, `${(most / DEG).toFixed(2)}°`);
  w.dispose();
});

test("backing with the wheel turned, the trailer swings off the other way and keeps going (no formula: its wheels)", async () => {
  const { w, d, angles } = await rig(0);
  // (S held at a stop: into reverse)
  w.run(C({ down: 1 }), 1);
  w.run(C({ down: 0.4, steer: 0.5 }), 6);
  const a = angles().rel;
  assert.ok(Math.abs(a) > 10 * DEG, `jack-knifing backward: ${(a / DEG).toFixed(1)}°`);
  assert.ok(d.s.v.x * Math.cos(0) < 0.5, "going back");
  w.dispose();
});

test("locked up in a bend on ice with no aids, it jack-knifes; with the aids it stays nearer straight", async () => {
  const most: number[] = [];
  for (const helps of [RAW, HELPS]) {
    const { w, d, angles } = await rig(0, flatWorld("ice"));
    w.run(C({ up: 1 }), 40, helps, () => kmh(d) >= 40);
    let m = 0;
    w.run(C({ down: 1, steer: 0.35 }), 8, helps, () => {
      m = Math.max(m, Math.abs(angles().rel));
      return kmh(d) < 1;
    });
    most.push(m);
    w.dispose();
  }
  assert.ok(most[0] > 25 * DEG, `no aids: ${(most[0] / DEG).toFixed(1)}°`);
  assert.ok(most[1] < most[0] * 0.6, `aids: ${(most[1] / DEG).toFixed(1)}° vs ${(most[0] / DEG).toFixed(1)}°`);
});

test("loaded and flung into a bend: with no aids its wheels lift and it swings out; the aids keep it lower and nearer", async () => {
  const roll: number[] = [];
  const rel: number[] = [];
  for (const helps of [RAW, HELPS]) {
    const { w, d, angles } = await rig(RIG.most);
    upTo(w, d, 65, helps);
    let r = 0;
    let a = 0;
    w.run(C({ up: 1, steer: 0.25 }), 8, helps, () => {
      r = Math.max(r, Math.abs(angles().roll));
      a = Math.max(a, Math.abs(angles().rel));
      return false;
    });
    roll.push(r);
    rel.push(a);
    w.dispose();
  }
  assert.ok(roll[0] > 15 * DEG, `no aids: rolled ${(roll[0] / DEG).toFixed(1)}°`);
  assert.ok(roll[1] < roll[0] * 0.75, `aids: rolled ${(roll[1] / DEG).toFixed(1)}°`);
  assert.ok(rel[1] < rel[0], `swung: ${rel.map((x) => (x / DEG).toFixed(1))}`);
});

test("(phase 8) a trailer tyre shot out: a kick, then a drag — the rig slower to 50, still near straight behind", async () => {
  const time: number[] = [];
  for (const shot of [false, true]) {
    const { w, d, t, angles } = await rig(0);
    upTo(w, d, 30);
    if (shot) t.burst(0b0101);
    let t0 = 0;
    let most = 0;
    w.run(C({ up: 1 }), 60, HELPS, (_s, tt) => {
      t0 = tt;
      most = Math.max(most, Math.abs(angles().rel));
      return kmh(d) >= 50;
    });
    time.push(t0);
    assert.ok(most < 6 * DEG, `straight behind: ${(most / DEG).toFixed(1)}°`);
    if (shot) assert.equal(t.flats, 0b0101);
    w.dispose();
  }
  assert.ok(time[1] > time[0] * 1.03, `30 to 50: ${time.map((x) => x.toFixed(2))}`);
});

test("(phase 8) the rig over on its roof, stopped: in a moment it may be righted — both on their wheels, the trailer behind", async () => {
  const { w, d, t, angles } = await rig(0);
  // (both turned over onto their roofs where they stand)
  const q = { x: 1, y: 0, z: 0, w: 0 };
  const p = { x: d.s.p.x, y: 3.2, z: d.s.p.z };
  d.car.place(p.x, p.y, p.z, [q.x, q.y, q.z, q.w], [0, 0, 0], [0, 0, 0]);
  d.prime();
  d.placeTrailer(0);
  w.run(NONE, 3);
  assert.ok(
    d.canRight,
    `may be righted: up ${rotateUp(d.s.q).toFixed(2)} / ${rotateUp(t.st.q).toFixed(2)}, ${kmh(d).toFixed(1)} km/h`,
  );
  assert.ok(d.right(w.cw), "righted");
  w.run(NONE, 2);
  const upT = rotateUp(t.st.q);
  const upD = rotateUp(d.s.q);
  assert.ok(upD > 0.95 && upT > 0.95, `upright: tractor ${upD.toFixed(2)}, trailer ${upT.toFixed(2)}`);
  assert.ok(Math.abs(angles().rel) < 3 * DEG, `behind it: ${(angles().rel / DEG).toFixed(1)}°`);
  w.dispose();
});

test("(phase 8) the tractor put somewhere else (a snap, pulled out): its trailer with it, the kingpin in the jaws", async () => {
  const { w, d, t } = await rig(0);
  const a = 0.6;
  const q = { x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) };
  d.car.place(d.s.p.x + 25, d.s.p.y, d.s.p.z - 10, [q.x, q.y, q.z, q.w], [0, 0, 0], [0, 0, 0]);
  d.prime();
  d.placeTrailer(0.2);
  w.run(NONE, 1);
  const k = t.kingpin();
  const f = fifthWheel(LORRY, d.s);
  assert.ok(Math.hypot(k[0] - f[0], k[1] - f[1], k[2] - f[2]) < 0.03, "kingpin in the fifth wheel");
  assert.ok(Math.hypot(t.st.v.x, t.st.v.y, t.st.v.z) < 0.5, `still: ${Math.hypot(t.st.v.x, t.st.v.z).toFixed(2)} m/s`);
  w.dispose();
});

test("the tractor gone, its trailer goes with it", async () => {
  const { w, d } = await rig(0);
  assert.equal(w.world.carCount(), 2);
  w.remove(d);
  assert.equal(w.world.carCount(), 0);
  w.dispose();
});

test("the trailer's place and angles agree: placed at rel, read back as rel; its quaternion round-trips", () => {
  const pose = { p: { x: 3, y: 1.2, z: -4 }, q: { x: 0, y: Math.sin(-0.3), z: 0, w: Math.cos(-0.3) } };
  for (const rel of [-1.2, -0.3, 0, 0.5, 1.3]) {
    const at = trailerPlace(LORRY, pose, rel, 0);
    const q = { x: at.q[0], y: at.q[1], z: at.q[2], w: at.q[3] };
    assert.ok(Math.abs(trailerAngles(pose.q, q).rel - rel) < 1e-6);
  }
  const q = trailerQuat(0.7, 0.1, -0.05);
  const a = trailerAngles({ x: 0, y: 0, z: 0, w: 1 }, q);
  assert.ok(Math.abs(a.rel - 0.7) < 1e-6 && Math.abs(a.pitch - 0.1) < 1e-3 && Math.abs(a.roll + 0.05) < 2e-3);
  assert.ok(TRAILER.pin > 1 && TRAILER.pin < 1.4);
});
