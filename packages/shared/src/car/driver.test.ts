import assert from "node:assert/strict";
import { test } from "node:test";
import type { P } from "../grounds.ts";
import { Driver, Junctions, type Obstacle, railStep, type Sense } from "./driver.ts";
import { buildLanes, type LaneWay, lanePath, nearestLane, pointOn, type Seg } from "./lanes.ts";

// Plan 143 phases 2–4: the lanes made from ways, and a driver along them on rails — cruising, giving way, going round
// what's left in its lane, put back on the road past what it can't.

const line = (a: P, b: P): P[] => {
  const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]));
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as P);
};
// a road east–west, a street from its middle south to a dead end, a driveway off its west end north
const WAYS: LaneWay[] = [
  { key: "road", kind: "road", w: 9, line: line([0, 0], [400, 0]) },
  { key: "st", kind: "street", w: 8, line: line([200, 0], [200, 150]) },
  { key: "drive", kind: "driveway", w: 7, line: line([0, 0], [0, -120]) },
];
const g = buildLanes(WAYS);
/** (a test's: what must be there) */
function must<T>(x: T | null | undefined, what = "it"): T {
  assert.ok(x, `${what} is there`);
  return x;
}

const sense = (j: Junctions, obstacles: Obstacle[] = [], now = 0, seen = true): Sense => ({
  now,
  obstacles,
  seen,
  junctions: j,
  cars: [],
});

test("lanes: a lane each way on every road, kept to the right; curves at the junctions, none back the way it came", () => {
  // road cut at the street: two roads; the street one; the driveway one — four roads, eight lanes
  assert.equal(g.lanes.length, 8);
  const east = g.lanes.find((l) => l.way === "road" && pointOn(l.r, 5).a > -0.1 && pointOn(l.r, 5).a < 0.1);
  assert.ok(east);
  // (east: the right is +z — south)
  assert.ok(pointOn(east.r, 5).z > 1, `kept right: ${pointOn(east.r, 5).z}`);
  const t = g.nodes.find((n) => Math.hypot(n.x - 200, n.z) < 5);
  assert.ok(t && !t.dead);
  const here = g.links.filter((k) => k.node === t.id);
  // three ways in, two ways out of each: six curves
  assert.equal(here.length, 6);
  assert.ok(here.every((k) => k.turn !== "u"));
  // the street gives way to the road
  for (const k of here)
    assert.equal(k.yields, g.lanes[k.from].way === "st" || (k.turn === "left" && g.lanes[k.to].way === "st"));
  // a dead end: the way round
  const dead = g.nodes.find((n) => Math.hypot(n.x - 200, n.z - 150) < 5);
  assert.ok(dead?.dead);
  assert.ok(g.links.some((k) => k.node === dead.id && k.turn === "u"));
});

test("lanes: a way from anywhere to anywhere", () => {
  const a = must(nearestLane(g, 0, -100));
  const b = must(nearestLane(g, 200, 140, 60, undefined, Math.PI / 2));
  const p = lanePath(g, a, b);
  assert.ok(p, "found");
  const ways = p.filter((s) => s.k === "lane").map((s) => g.lanes[(s as { id: number }).id].way);
  assert.deepEqual([...new Set(ways)], ["drive", "road", "st"]);
});

/** A driver run on rails for `secs`; where it got. */
function run(d: Driver, start: { x: number; z: number; a: number }, secs: number, s: (t: number) => Sense) {
  let x = start.x;
  let z = start.z;
  let a = start.a;
  let v = 0;
  const log = { honks: 0, maxV: 0, resets: 0, minGap: Number.POSITIVE_INFINITY };
  const dt = 0.1;
  for (let t = 0; t < secs; t += dt) {
    const o = d.think(dt, x, z, a, v, s(t));
    if (o.horn) log.honks++;
    if (o.reset) {
      log.resets++;
      ({ x, z, a } = o.reset);
      v = 0;
      continue;
    }
    const st = railStep(o, v, dt);
    x = st.x;
    z = st.z;
    a = st.a;
    v = st.v;
    log.maxV = Math.max(log.maxV, v);
  }
  return { x, z, a, v, ...log };
}
const startOn = (lane: number, s0: number) => {
  const p = pointOn(g.lanes[lane].r, s0);
  return { x: p.x, z: p.z, a: p.a };
};
const eastLane = () => {
  const l = g.lanes.find((k) => k.way === "road" && Math.abs(pointOn(k.r, 5).a) < 0.1 && pointOn(k.r, 2).x < 50);
  if (!l) throw new Error("no east lane");
  return l.id;
};

test("cruising: on and on, a random turn at each junction, never off the lanes it may", () => {
  const j = new Junctions();
  const d = new Driver(g, "a", 0.9, 2.3, 17);
  const L = eastLane();
  d.setPath([{ k: "lane", id: L, s0: 5, s1: g.lanes[L].r.len }]);
  d.more = (last: Seg) => {
    if (last.k !== "lane") return null;
    const ks = g.next[last.id];
    if (!ks.length) return null;
    const k = g.links[ks[Math.floor(Math.random() * ks.length)]];
    return [
      { k: "link", id: k.id },
      { k: "lane", id: k.to, s0: 0, s1: g.lanes[k.to].r.len },
    ];
  };
  const r = run(d, startOn(L, 5), 120, (t) => sense(j, [], t * 1000));
  assert.ok(d.abs > 800, `drove ${d.abs.toFixed(0)} m`);
  assert.ok(r.maxV <= 17.01, "no faster than the road");
  // still on a lane's line
  const n = nearestLane(g, r.x, r.z, 10);
  assert.ok(n && n.d < 3, `on the lanes: ${JSON.stringify(n)}`);
});

test("a car left in its lane: stops short, honks, goes round it in the other lane and on", () => {
  const j = new Junctions();
  const d = new Driver(g, "a", 0.9, 2.3, 17);
  const L = eastLane();
  d.setPath([{ k: "lane", id: L, s0: 5, s1: 190 }]);
  const parked = pointOn(g.lanes[L].r, 80);
  const ob: Obstacle = { x: parked.x, z: parked.z, r: 2.4 };
  const r = run(d, startOn(L, 5), 60, (t) => sense(j, [ob], t * 1000));
  assert.ok(r.honks >= 1, "honked");
  assert.ok(r.x > parked.x + 20, `past it: ${r.x.toFixed(1)}`);
  assert.equal(r.resets, 0, "drove round, not put past");
});

test("never through it: what it can't get round, waited at — and put past it once nobody's looking", () => {
  const j = new Junctions();
  const d = new Driver(g, "a", 0.9, 2.3, 17);
  const L = eastLane();
  d.setPath([{ k: "lane", id: L, s0: 5, s1: 190 }]);
  // a wall across the whole road and its verges
  const wall: Obstacle[] = [];
  for (let zz = -12; zz <= 12; zz += 2) wall.push({ x: 90, z: zz, r: 1.2 });
  let minD = Number.POSITIVE_INFINITY;
  let reached = false;
  const seenUntil = 50;
  let x = 0;
  const dt = 0.1;
  let zc = 0;
  let a = 0;
  let v = 0;
  const p0 = startOn(L, 5);
  x = p0.x;
  zc = p0.z;
  a = p0.a;
  let resets = 0;
  for (let t = 0; t < 120; t += dt) {
    const o = d.think(dt, x, zc, a, v, sense(j, wall, t * 1000, t < seenUntil));
    if (o.reset) {
      resets++;
      assert.ok(t >= seenUntil, "not put past it under someone's eyes");
      ({ x, z: zc, a } = o.reset);
      v = 0;
      continue;
    }
    const st = railStep(o, v, dt);
    ({ x, z: zc, a, v } = st);
    if (x < 90) minD = Math.min(minD, 90 - x);
    if (x > 100) reached = true;
  }
  assert.ok(minD > 1.5, `never into it: ${minD.toFixed(2)}`);
  assert.ok(resets >= 1 && reached, "put past it");
});

test("junctions: one curve at a time where they cross; the lesser road waits for the greater", () => {
  const j = new Junctions();
  const t = must(g.nodes.find((n) => Math.hypot(n.x - 200, n.z) < 5));
  const here = g.links.filter((k) => k.node === t.id);
  const fromStreet = must(here.find((k) => g.lanes[k.from].way === "st" && k.turn === "left"));
  const straight = must(here.find((k) => k.conflicts.includes(fromStreet.id) && !k.yields));
  assert.ok(straight, "the road's straight on crosses the street's left turn");
  // a third car holds a curve crossing both: the street's asks first, the road's after — both wait
  const third = must(here.find((k) => k.conflicts.includes(fromStreet.id) && k.conflicts.includes(straight.id)));
  assert.ok(third);
  assert.equal(j.ask("third", third.id, third.conflicts, false, 0), true);
  assert.equal(j.ask("street", fromStreet.id, fromStreet.conflicts, true, 1), false);
  assert.equal(j.ask("road", straight.id, straight.conflicts, false, 2), false);
  j.release("third");
  // through: the greater road goes first, though the street's was there before it
  assert.equal(j.ask("street", fromStreet.id, fromStreet.conflicts, true, 3), false);
  assert.equal(j.ask("road", straight.id, straight.conflicts, false, 4), true);
  assert.equal(j.ask("street", fromStreet.id, fromStreet.conflicts, true, 5), false);
  j.release("road");
  assert.equal(j.ask("street", fromStreet.id, fromStreet.conflicts, true, 6), true);
});

test("floored away (F10a, shot at): faster than the road, and through a junction it would have waited at", () => {
  const t = must(g.nodes.find((n) => Math.hypot(n.x - 200, n.z) < 5));
  const here = g.links.filter((k) => k.node === t.id);
  const turn = must(here.find((k) => g.lanes[k.from].way === "st" && k.turn === "left"));
  const other = must(here.find((k) => k.conflicts.includes(turn.id)));
  const lane = g.lanes[turn.from];
  const run = (rush: number) => {
    const j = new Junctions();
    // (someone holds a curve across its turn the whole time)
    j.ask("other", other.id, other.conflicts, false, 0);
    const d = new Driver(g, "me", 0.9, 2.3, 17);
    d.rush = rush;
    const s0 = Math.max(0, lane.r.len - 60);
    d.setPath([
      { k: "lane", id: lane.id, s0, s1: lane.r.len },
      { k: "link", id: turn.id },
      { k: "lane", id: turn.to, s0: 0, s1: g.lanes[turn.to].r.len },
    ]);
    const p = pointOn(lane.r, s0);
    let c = { x: p.x, z: p.z, a: p.a, v: 0 };
    let top = 0;
    for (let i = 0; i < 20 * 15; i++) {
      j.ask("other", other.id, other.conflicts, false, i * 50);
      const o = d.think(0.05, c.x, c.z, c.a, c.v, sense(j, [], i * 50));
      const s = railStep(o, c.v, 0.05);
      c = { x: s.x, z: s.z, a: s.a, v: s.v };
      top = Math.max(top, c.v);
    }
    return { through: d.lane()?.id === turn.to || c.x < 190, top };
  };
  const calm = run(0);
  assert.equal(calm.through, false, "calm: it waits its turn");
  const fled = run(30);
  assert.equal(fled.through, true, "floored: through");
  assert.ok(fled.top > calm.top + 1, `faster: ${fled.top.toFixed(1)} vs ${calm.top.toFixed(1)}`);
});
