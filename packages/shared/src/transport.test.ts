import assert from "node:assert/strict";
import test from "node:test";
import { BUILDINGS, DEPOT } from "./grounds.ts";
import { JOBS } from "./jobs.ts";
import {
  ARMS_STACK,
  armsStack,
  atStop,
  BACK,
  BOX,
  BUS_HOLD_MS,
  backOf,
  backSecure,
  boxAfter,
  busStopPay,
  CARGO,
  CHAIN_MAX,
  carrySpeed,
  carryWeight,
  chainNext,
  fitsIn,
  handedWhen,
  handOver,
  kindsAt,
  loadLine,
  loadSecure,
  loadSize,
  meter,
  payFor,
  payloadKg,
  priceOf,
  RECEIVER,
  RULES,
  receiverLine,
  SHOP_HOURS,
  shopOpen,
  stopName,
  strapsOn,
  trolleyCode,
  trolleyStack,
  warmth,
} from "./transport.ts";

// Transport's sums (docs/plan/145-transport.md): the depot where it hires, the kinds by rank, the pay rules.

test("Transport hires at the depot's window, the depot a building on the Grounds", () => {
  const p = JOBS.transport.place;
  assert.ok(p);
  assert.equal(p.x, DEPOT.window.x);
  assert.equal(p.y, DEPOT.window.z);
  const d = BUILDINGS.find((b) => b.key === "depot");
  assert.ok(d, "the depot on the Grounds");
  // (plan 157: the dispatcher's annex stands 2 m out of the south wall — the hatch is on its front)
  assert.ok(p.y > DEPOT.z1 && p.y - DEPOT.z1 < 3, "the window just out from its annex on the south wall");
});

test("the kinds open by rank: food and parcels, then cargo, the taxi, the bus", () => {
  assert.deepEqual(kindsAt(0), ["food", "parcels"]);
  assert.deepEqual(kindsAt(100), ["food", "parcels", "cargo"]);
  assert.deepEqual(kindsAt(300), ["food", "parcels", "cargo", "taxi"]);
  assert.deepEqual(kindsAt(9999), ["food", "parcels", "cargo", "taxi", "bus"]);
});

test("food's warm through its time, cold at twice it; late food pays half", () => {
  assert.equal(warmth(0, 60_000), 1);
  assert.equal(warmth(60_000, 60_000), 1);
  assert.equal(warmth(90_000, 60_000), 0.5);
  assert.equal(warmth(500_000, 60_000), 0);
  const l = { kind: "food" as const, pay: 100, time: 60_000 };
  assert.equal(payFor(l, { ms: 50_000 }).pay, 100);
  assert.equal(payFor(l, { ms: 20_000 }).tip, 20);
  assert.equal(payFor(l, { ms: 200_000 }).pay, 50);
  assert.equal(payFor(l, { ms: 20_000, damage: 0.5 }).tip, 0);
});

test("damage cuts the pay, your own vehicle adds to it, cargo late falls to half", () => {
  const c = { kind: "cargo" as const, pay: 200, time: 100_000 };
  assert.equal(payFor(c, { ms: 50_000 }).pay, 200);
  assert.equal(payFor(c, { ms: 50_000, own: true }).pay, 230);
  assert.equal(payFor(c, { ms: 50_000, damage: 0.25 }).pay, 150);
  assert.equal(payFor(c, { ms: 150_000 }).pay, 150);
  assert.equal(payFor(c, { ms: 900_000 }).pay, 100);
  assert.equal(payFor(c, { ms: 50_000 }).tip, 0);
});

test("prices grow with the way and the load; the meter; sizes; the board's line", () => {
  assert.ok(priceOf("cargo", 2000, 4).pay > priceOf("cargo", 500, 4).pay);
  assert.ok(priceOf("parcels", 500, 6).pay > priceOf("parcels", 500, 2).pay);
  // (plan 151 F3a: the meter in money — §25 flag fall, §4.50 a 100 m, priceOf's taxi line)
  assert.equal(meter(0), 25);
  assert.equal(meter(1000), 70);
  assert.ok(meter(2000) > meter(1000));
  assert.equal(loadSize({ cargo: "timber", n: 3 }), 3 * CARGO.timber.size);
  assert.equal(loadSize({ cargo: null, n: 1 }), 0);
  const s = { x: 0, z: 0, name: "Diner" };
  assert.equal(
    loadLine({ kind: "food", from: s, to: [{ x: 1, z: 1, name: "Ana's home" }] }),
    "Food · Diner → Ana's home",
  );
  assert.equal(loadLine({ kind: "parcels", from: s, to: [s, s, s] }, true), "Encomendas · Diner → Diner (3)");
});

test("the back point: a car's tail; a lorry's trailer doors, swung with its angle", async () => {
  const { backPoint } = await import("./transport.ts");
  const { SPECS } = await import("./car/specs.ts");
  const van = backPoint("van", 0, 0, 0);
  assert.ok(Math.abs(van.x + SPECS.van.body.behind + 0.35) < 1e-9 && Math.abs(van.z) < 1e-9);
  const straight = backPoint("lorry", 0, 0, 0, 0);
  assert.ok(straight.x < -11 && Math.abs(straight.z) < 1e-9, `${straight.x}`);
  // (swung 30°: its doors off to the side the trailer's turned)
  const swung = backPoint("lorry", 0, 0, 0, Math.PI / 6);
  assert.ok(swung.z < -4, `${swung.z}`);
});

// ── plan 151 (docs/plan/151-transport-quality.md) ──

test("F3a: a cab's pay by the meter, held to 0.8–1.4× the route's price", () => {
  const t = { kind: "taxi" as const, pay: 100, time: 100_000 };
  // (late: no tip — the fare alone)
  assert.equal(payFor(t, { ms: 100_001, meterM: 0 }).pay, 80);
  assert.equal(payFor(t, { ms: 100_001, meterM: 100_000 }).pay, 140);
  const mid = meter(1500);
  assert.equal(payFor(t, { ms: 100_001, meterM: 1500 }).pay, Math.round(Math.max(80, Math.min(140, mid))));
});

test("the smooth-ride tip: hard brakes and hits take it; late, none; own car on a cab +15%", () => {
  const t = { kind: "taxi" as const, pay: 100, time: 100_000 };
  const smooth = payFor(t, { ms: 50_000 });
  assert.equal(smooth.tip, 30); // (early: TIP × 1.5)
  assert.equal(smooth.rough, 0);
  const braked = payFor(t, { ms: 50_000, brakes: 2 });
  assert.equal(braked.tip, 15);
  assert.equal(braked.rough, 15);
  assert.equal(payFor(t, { ms: 50_000, brakes: 1, hits: 1 }).tip, 8);
  assert.equal(payFor(t, { ms: 50_000, hits: 3 }).tip, 0);
  assert.equal(payFor(t, { ms: 80_000 }).tip, 20);
  assert.equal(payFor(t, { ms: 120_000 }).tip, 0);
  assert.equal(payFor(t, { ms: 120_000, own: true }).own, 15);
});

test("F4a: parcels left on the mat pay 80% of their share", () => {
  const p = { kind: "parcels" as const, pay: 100, time: 100_000 };
  assert.equal(payFor(p, { ms: 50_000 }).pay, 100);
  const half = payFor(p, { ms: 50_000, mat: 0.5 });
  assert.equal(half.mat, 10);
  assert.equal(half.pay, 90);
  assert.equal(payFor(p, { ms: 50_000, mat: 1 }).pay, 80);
});

test("F2a: the chain, +10% a run within 2 min of the last, up to +50%", () => {
  assert.equal(chainNext(0, 0, 1000), 0);
  assert.equal(chainNext(0, 1000, 60_000), 0.1);
  assert.equal(chainNext(0.1, 1000, 100_000), 0.2);
  assert.equal(chainNext(0.4, 1000, 100_000), 0.5);
  assert.equal(chainNext(CHAIN_MAX, 1000, 100_000), CHAIN_MAX);
  assert.equal(chainNext(0.3, 1000, 1000 + 121_000), 0);
  const c = { kind: "cargo" as const, pay: 200, time: 100_000 };
  const s = payFor(c, { ms: 50_000, chain: 0.2 });
  assert.equal(s.chain, 40);
  assert.equal(s.pay, 240);
});

test("F5a: a bus stop paid on its own, its on-time share by when it's served", () => {
  const l = { pay: 100, time: 100_000, to: [0, 1, 2, 3].map((i) => ({ x: i, z: 0, name: `S${i}` })) };
  assert.deepEqual(busStopPay(l, 0, 20_000), { pay: 25, late: 0 });
  assert.deepEqual(busStopPay(l, 3, 100_000), { pay: 25, late: 0 });
  const late = busStopPay(l, 0, 37_500);
  assert.equal(late.pay + late.late, 25);
  assert.ok(late.late > 0);
  assert.ok(busStopPay(l, 0, 10_000_000).pay >= 12);
  assert.equal(BUS_HOLD_MS, 4000);
});

test("phase 1: the stops' names composed by their tags, in English and Portuguese", () => {
  const dock = { x: 0, z: 0, name: "Hardware store dock", building: "hardware", tag: "dock" as const };
  assert.equal(stopName(dock), "Hardware store dock");
  assert.equal(stopName(dock, true), "Doca · Loja de ferragens");
  const home = { x: 0, z: 0, name: "Ana · Diner", building: "diner", tag: "home" as const, who: "Ana" };
  assert.equal(stopName(home, true), "Ana · Lanchonete");
  const bus = { x: 0, z: 0, name: "Stop · Diner", building: "diner", tag: "bus" as const, no: 2 };
  assert.equal(stopName(bus), "Stop · Diner");
  assert.equal(stopName(bus, true), "Parada · Lanchonete");
  const parcel = { x: 0, z: 0, name: "Bo's parcel", tag: "parcel" as const, who: "Bo" };
  assert.equal(stopName(parcel, true), "Encomenda de Bo");
  const from = { x: 0, z: 0, name: "Diner", building: "diner", tag: "door" as const };
  assert.equal(loadLine({ kind: "food", from, to: [home] }, true), "Comida · Lanchonete → Ana · Lanchonete");
  // (an untagged stop as it was named)
  assert.equal(stopName({ x: 0, z: 0, name: "Somewhere" }, true), "Somewhere");
});

test("fits: a load whole in a vehicle's back; the scooter's box food only", () => {
  assert.ok(fitsIn("van", "parcel", 6));
  assert.ok(!fitsIn("scooter", "parcel", 1));
  assert.ok(fitsIn("scooter", "pizza", 1));
  assert.ok(!fitsIn("sedan", "log", 1));
  assert.ok(fitsIn("lorry", "crate", 10));
});

test("the trolley's stack in heldAt round-trips, and never reads a time as one", () => {
  for (const c of Object.keys(CARGO) as (keyof typeof CARGO)[])
    for (let n = 1; n <= 7; n++) assert.deepEqual(trolleyStack(trolleyCode(c, n)), { cargo: c, n });
  assert.equal(trolleyStack(0), null);
  assert.equal(trolleyStack(Date.now()), null);
  assert.equal(trolleyStack(undefined), null);
});

test("F6a: payload kg aboard; heavy carries walk slower, a trolley's a third of it", () => {
  assert.equal(payloadKg("crate", 4), 4 * CARGO.crate.kg);
  assert.equal(payloadKg(null, 4), 0);
  assert.equal(carryWeight("bag"), 0);
  assert.equal(carryWeight("milk"), (CARGO.milk.kg - 5) / 40);
  // (six parcels on a trolley weigh as two in the arms: it rolls)
  assert.equal(carryWeight("parcel", 6, true), (CARGO.parcel.kg * 2 - 5) / 40);
  assert.equal(carrySpeed(0), 1);
  assert.equal(carrySpeed(1), 0.7);
  assert.ok(carrySpeed(carryWeight("log")) >= 0.7);
});

test("(2026-12-03) Main Street's loading bays: one at each dock's door on the street, no town car parked in one", async () => {
  const { BUILDINGS, KERB_BAYS, KERB_BAY_HALF, TOWN_CARS } = await import("./grounds.ts");
  const { DOCKS } = await import("./transport.ts");
  const { homesOf } = await import("./car/homes.ts");
  // (a dock whose door gives onto Main Street — its middle z −405 — has a bay at its door's x, on its side)
  for (const d of DOCKS) {
    const b = BUILDINGS.find((x) => x.key === d.building);
    if (!b) continue;
    const doorZ = b.face === "n" ? b.z0 : b.face === "s" ? b.z1 : null;
    if (doorZ === null || Math.abs(doorZ + 405) > 12) continue;
    const s = doorZ > -405 ? 1 : -1;
    const x = (b.x0 + b.x1) / 2;
    assert.ok(
      KERB_BAYS.some((k) => k.s === s && Math.abs(k.x - x) < 0.5),
      `${d.building}: no bay at its door (x ${x}, side ${s})`,
    );
  }
  assert.ok(
    TOWN_CARS.some((c) => c.bay),
    "some town car stood where a bay is now",
  );
  for (const h of homesOf(null))
    for (const k of KERB_BAYS)
      assert.ok(
        !(Math.abs(h.x - k.x) < KERB_BAY_HALF + 2 && Math.abs(h.z - (-405 + k.s * 5.7)) < 1.5),
        `${h.id} parked in the bay at x ${k.x}`,
      );
});

// (plan 159 F3a) a hand-over's reach: the stop's point a step out from the door, or the door itself; a dock's only its
test("at a stop: its point, or its door itself — a dock's its point only", () => {
  const s = { x: 10, z: 0, name: "Home", door: [8, 0] as [number, number] };
  assert.ok(atStop(s, 12, 0, 3.5));
  assert.ok(!atStop(s, 14, 0, 3.5));
  // (round the corner by the door: past the point's reach, by the door)
  assert.ok(atStop(s, 6.5, 1.5, 3.5), "by its door");
  assert.ok(!atStop(s, 6.5, 1.5, 3.5, false), "a dock: not by a door");
  assert.ok(!atStop({ ...s, door: undefined }, 6.5, 1.5, 3.5));
});

test("(plan 168 phase 4) a stack of parcels in the arms: its count in heldAt, 2 to 3 — anything else is one", () => {
  assert.equal(ARMS_STACK, 3);
  assert.equal(armsStack("load_parcel", 2), 2);
  assert.equal(armsStack("load_parcel", 3), 3);
  assert.equal(armsStack("load_parcel", 0), 1);
  assert.equal(armsStack("load_parcel", undefined), 1);
  assert.equal(armsStack("load_parcel", 1_764_000_000_000), 1);
  assert.equal(armsStack("load_crate", 3), 1);
});

test("(plan 168 phase 5) a back's state: doors shut is secure; a pickup's shut and strapped; a boot's always", () => {
  assert.equal(backOf("van"), "doors");
  assert.equal(backOf("pickup"), "tailgate");
  assert.equal(backOf("sedan"), null);
  assert.ok(backSecure("sedan", 0) && backSecure("scooter", BACK.open));
  assert.ok(backSecure("van", 0) && !backSecure("van", BACK.open));
  assert.ok(!backSecure("pickup", 0), "tailgate up, not strapped: loose");
  assert.ok(backSecure("pickup", BACK.strapped));
  assert.ok(!backSecure("pickup", BACK.strapped | BACK.open));
  assert.ok(strapsOn("pickup") && !strapsOn("boxtruck"));
});

test("(plan 168 phase 6) a state a box, a rule a cargo: a knock dents or ruins by the cargo; never better", () => {
  assert.equal(boxAfter("crate", BOX.whole, 0.2), BOX.whole);
  assert.equal(boxAfter("crate", BOX.whole, 0.5), BOX.dented);
  assert.equal(boxAfter("crate", BOX.dented, 0.5), BOX.ruined);
  assert.equal(boxAfter("crate", BOX.whole, 0.9), BOX.ruined);
  assert.equal(boxAfter("crate", BOX.ruined, 0.1), BOX.ruined);
  // tools break at a knock a crate shrugs off; hay never
  assert.equal(boxAfter("tools", BOX.whole, 0.25), BOX.dented);
  assert.equal(boxAfter("crate", BOX.whole, 0.25), BOX.whole);
  assert.equal(boxAfter("hay", BOX.whole, 1), BOX.whole);
  assert.ok(RULES.milk.tips && RULES.hay.wind && RULES.timber.long);
  // timber over a let-down tailgate: strapped is all it needs; a crate needs it up too
  assert.ok(loadSecure("pickup", BACK.open | BACK.strapped, "timber"));
  assert.ok(!loadSecure("pickup", BACK.open | BACK.strapped, "crate"));
  assert.ok(!loadSecure("pickup", BACK.open, "timber"));
  assert.ok(loadSecure("van", 0, "timber"));
});

test("(plan 168 phase 7) the receiver: the good ones first, the ruined refused; a line by what they got", () => {
  // five still mine, one ruined, two dented: handing three over — all taken, none of them the ruined one
  assert.deepEqual(handOver(3, 5, 2, 1), { ok: 3, refused: 0, dented: 1 });
  // the last one's the ruined one
  assert.deepEqual(handOver(1, 1, 0, 1), { ok: 0, refused: 1, dented: 0 });
  // a pallet of four, two of what's left ruined
  assert.deepEqual(handOver(4, 4, 0, 2), { ok: 2, refused: 2, dented: 0 });
  assert.equal(handedWhen(10, 100), "early");
  assert.equal(handedWhen(80, 100), "ontime");
  assert.equal(handedWhen(120, 100), "late");
  const n = Object.values(RECEIVER).reduce((a, l) => a + l.length, 0);
  assert.equal(n, 30);
  assert.ok(RECEIVER.refused.includes(receiverLine({ state: "refused", when: "early" }, 0.5) as never));
  assert.ok(RECEIVER.dented.includes(receiverLine({ state: "dented", when: "ontime", warm: 1 }, 0.99) as never));
  assert.ok(RECEIVER.cold.includes(receiverLine({ state: "whole", when: "late", warm: 0.1 }, 0) as never));
  assert.ok(RECEIVER.late.includes(receiverLine({ state: "whole", when: "late" }, 0) as never));
  assert.ok(
    RECEIVER.short.includes(receiverLine({ state: "whole", when: "late", dock: true, short: true }, 0) as never),
  );
  for (const l of Object.values(RECEIVER)) for (const [en, pt] of l) assert.ok(en.length < 120 && pt.length < 120);
});

test("(plan 168 phase 8) kitchens and the post office by the hour: the diner never shuts, the bar's open over midnight", () => {
  for (let h = 0; h < 24; h++) assert.ok(shopOpen("diner", h));
  assert.ok(shopOpen("bakery", 6) && !shopOpen("bakery", 21));
  assert.ok(shopOpen("bar", 23) && shopOpen("bar", 1) && !shopOpen("bar", 10));
  assert.ok(shopOpen("post", 9) && !shopOpen("post", 22) && !shopOpen("post", 3));
  assert.ok(shopOpen("market", 3), "no hours: always");
  // at every hour a kitchen cooks
  for (let h = 0; h < 24; h++) assert.ok(["diner", "bakery", "bar"].some((k) => shopOpen(k, h)));
  assert.equal(Object.keys(SHOP_HOURS).length, 4);
});

test("(plan 168 phase 9, F12a) the thermal backpack: on foot, a bicycle, a scooter — never in a car; three orders, half the cooling", async () => {
  const { PACK, packWorn, PLACES } = await import("./transport");
  const { WORN, wears } = await import("./worn");
  assert.ok(packWorn(null) && packWorn("bike_town") && packWorn("bike_bmx") && packWorn("scooter"));
  assert.ok(!packWorn("van") && !packWorn("hatch") && !packWorn("bus"));
  assert.equal(PACK.holds, 3);
  assert.ok(PACK.batch[0] >= 2 && PACK.batch[1] <= PACK.holds);
  assert.ok(PACK.cool > 0 && PACK.cool < 1);
  assert.equal(PLACES.scooter, 4);
  assert.equal(WORN.thermal, 64);
  assert.ok(wears(64, "thermal") && !wears(63, "thermal"));
});

test("(plan 168 phase 10, F5a) drop-and-hook: a trailer stood in a bay is in it — straight, its doors by the bumpers", async () => {
  const { HOOK, hookDrop, dockPose } = await import("./transport");
  const { inBay, bayGrade } = await import("./docks");
  const { dropBack, trailerHitch } = await import("./car/trailer");
  for (const a of [0, 1.1, Math.PI / 2, -2.4]) {
    const bay = { x: 40, z: -12, a };
    const d = hookDrop(bay);
    assert.equal(d.a, a);
    const b = dropBack(d);
    assert.ok(Math.abs(Math.hypot(b.x - bay.x, b.z - bay.z) - 0.8) < 1e-6, "its doors 0.8 m off the wall");
    // (a tractor under it, straight: the rig's in the bay, a good grade)
    const h = trailerHitch(0, 0, a);
    const { pose, width } = dockPose(bay, "lorry", d.x - h.x, d.z - h.z, a, 0);
    assert.ok(inBay(pose, width), JSON.stringify(pose));
    assert.ok(bayGrade(pose, width) > 0.9);
  }
  assert.ok(HOOK.share > 0 && HOOK.share < 1 && HOOK.bonus > 0 && HOOK.bonus < 1);
});

test("(plan 168 phase 11, F10a) the fare's mood: what weighs on the tip; the meter by the second; forty lines and more", async () => {
  const { FARE_LINES, FARE_MOODS, MOODS, fareLine, meter, payFor, METER_SEC } = await import("./transport");
  const l = { kind: "taxi" as const, pay: 100, time: 120_000 };
  const base = { ms: 60_000, meterM: 0 };
  const tip = (o: Parameters<typeof payFor>[1]) => payFor(l, o).tip;
  // early: a hurried fare tips more for it than a sleepy one
  assert.ok(tip({ ...base, mood: "hurry" }) > tip({ ...base, mood: "chatty" }));
  assert.ok(tip({ ...base, mood: "chatty" }) > tip({ ...base, mood: "sleepy" }));
  // a hard brake: a nervous fare's tip gone twice as fast as a chatty one's, a hurried one's half as fast
  const b = (mood: "nervous" | "chatty" | "hurry") =>
    payFor(l, { ms: 100_000, meterM: 0, mood, brakes: 1 }).rough / payFor(l, { ms: 100_000, meterM: 0, mood }).tip;
  assert.ok(b("nervous") > b("chatty") && b("chatty") > b("hurry"));
  // late: a tourist doesn't mind (still tips), one in a hurry minds twice
  const late = { ms: 180_000, meterM: 0 };
  assert.ok(tip({ ...late, mood: "tourist" }) > 0);
  assert.equal(tip({ ...late, mood: "chatty" }), 0);
  assert.equal(payFor(l, { ...late, mood: "tourist" }).late, 0);
  assert.ok(payFor(l, { ...late, mood: "hurry" }).late > payFor(l, { ...late, mood: "chatty" }).late);
  // the long way: a tourist's tip half as much again
  const short = payFor(l, { ms: 100_000, meterM: 1000, route: 1000, mood: "tourist" });
  const long = payFor(l, { ms: 100_000, meterM: 1300, route: 1000, mood: "tourist" });
  assert.ok(long.tip > short.tip * 1.3);
  // the meter by the second
  assert.equal(meter(1000, 100) - meter(1000), Math.round(100 * METER_SEC));
  let n = 0;
  for (const m of FARE_MOODS) {
    assert.ok(MOODS[m].name[0] && MOODS[m].name[1]);
    for (const [what, ls] of Object.entries(FARE_LINES[m])) {
      assert.ok(ls.length > 0, `${m}.${what}`);
      n += ls.length;
      for (const x of ls) assert.ok(x[0] && x[1] && Buffer.byteLength(x[1]) < 200);
    }
    assert.deepEqual(fareLine(m, "in", 0), FARE_LINES[m].in[0]);
    assert.ok(fareLine(m, "way", 0.999));
  }
  assert.ok(n >= 40, `${n} lines`);
});

test("(plan 168 phase 12, F10a) the bus: a timetable by stop, the kerb's grade, what the ride does to a stop's pay", async () => {
  const { BUS, busDue, busWhen, busRide, kerbGrade, STOP_REACH } = await import("./transport");
  const l = { time: 400_000, to: [{}, {}, {}, {}] as never[] };
  assert.equal(busDue(l, 0), 100_000);
  assert.equal(busDue(l, 3), 400_000);
  assert.equal(busWhen(l, 1, 200_001), "late");
  assert.equal(busWhen(l, 1, 180_000), "on");
  assert.equal(busWhen(l, 1, 200_000 - BUS.early - 1), "early");
  assert.equal(kerbGrade(1), 1);
  assert.equal(kerbGrade(STOP_REACH), 0);
  assert.ok(kerbGrade(5) > 0 && kerbGrade(5) < 1);
  assert.ok(Math.abs(busRide({ rough: 0, kerb: 1, when: "on" }) - 1.1) < 1e-9);
  assert.ok(Math.abs(busRide({ rough: 0, kerb: 0, when: "on" }) - 1) < 1e-9);
  assert.ok(Math.abs(busRide({ rough: 2, kerb: 0, when: "on" }) - 0.8) < 1e-9);
  assert.ok(busRide({ rough: 0, kerb: 1, when: "early" }) < busRide({ rough: 0, kerb: 1, when: "on" }));
  assert.equal(busRide({ rough: 9, kerb: 0, when: "early" }), 0.6);
});

test("(plan 168 phase 16) glass: the Senior driver's — a knock a crate shrugs off cracks a pane, laid over it's gone", async () => {
  const { BOX, CARGO, CARGO_BOX, GLASS_RANK, RULES, boxAfter, heldOfCargo, cargoOfHeld } = await import("./transport");
  const { isLoadHeld } = await import("./held");
  assert.equal(GLASS_RANK, 4);
  assert.ok(CARGO.glass.frail > CARGO.milk.frail);
  assert.equal(CARGO_BOX.glass.length, 3);
  assert.ok(RULES.glass.dent < RULES.tools.dent && RULES.glass.ruin < RULES.tools.ruin && RULES.glass.tips);
  // (a knock that leaves a crate whole cracks a pane; one that dents a crate ruins it)
  assert.equal(boxAfter("crate", BOX.whole, 0.2), BOX.whole);
  assert.equal(boxAfter("glass", BOX.whole, 0.2), BOX.dented);
  assert.equal(boxAfter("glass", BOX.whole, 0.5), BOX.ruined);
  assert.ok(isLoadHeld(heldOfCargo("glass")));
  assert.equal(cargoOfHeld("load_glass"), "glass");
});

test("(plan 168 phase 15) the people: two dispatchers by the hour, a dock hand's couple of lines by his dock", async () => {
  const { DISPATCH, DISPATCHERS, dispatcherAt, dispatchLine, DOCK_HAND, dockHandLine, COOK_WAIT, CLERK_SAYS } =
    await import("./transport");
  assert.equal(dispatcherAt(6), "day");
  assert.equal(dispatcherAt(17.9), "day");
  assert.equal(dispatcherAt(18), "night");
  assert.equal(dispatcherAt(3), "night");
  assert.ok(dispatchLine(10, "first", 0)[0].startsWith(`${DISPATCHERS.day.name}: “`));
  assert.ok(dispatchLine(23, "good", 0.99)[1].startsWith(`${DISPATCHERS.night.name}: “`));
  for (const who of ["day", "night"] as const)
    for (const ls of Object.values(DISPATCH[who])) {
      assert.ok(ls.length > 0);
      for (const l of ls) assert.ok(l[0] && l[1] && Buffer.byteLength(l[1]) < 200);
    }
  // the same man at the same dock: the same two lines, another dock another man's
  assert.deepEqual(dockHandLine("sawmill", "in", 0), dockHandLine("sawmill", "in", 2));
  assert.notDeepEqual(dockHandLine("sawmill", "in", 0), dockHandLine("sawmill", "in", 1));
  assert.ok(DOCK_HAND.in.includes(dockHandLine("barn", "in")) && DOCK_HAND.done.includes(dockHandLine("barn", "done")));
  assert.ok(COOK_WAIT.length >= 3 && CLERK_SAYS.length >= 3);
});
