import assert from "node:assert/strict";
import test from "node:test";
import {
  ARREST,
  arrestShares,
  CALL,
  CRIMES,
  CUFF_MS,
  callLine,
  callPriority,
  callUnits,
  carRank,
  factBy,
  inSight,
  JAIL_MAX,
  jailMs,
  KIT,
  KIT_LINES,
  type LawCall,
  OFFENCE_KINDS,
  OFFENCES,
  offenceBy,
  offLadder,
  overStrip,
  pits,
  rackIssue,
  responsePay,
  SIGHT,
  STATION_LINES,
  STOP,
  STOP_FACTS,
  STRIP,
  sheetCharges,
  stationLine,
  stopEnds,
  stopPay,
  tackles,
  temperBy,
  UNIT_LINES,
  UNITS,
  unitLine,
} from "./law.ts";

test("(plan 169 phase 2) sight: a cone ahead by the hour, a beam's reach at night, heard all round up close", () => {
  const o = { x: 0, y: 0, yaw: 0 };
  // ahead, by day: to 55 m; at night: 30 m — 55 again down a torch's beam
  assert.equal(inSight(o, { x: 50, y: 0 }, 0), true);
  assert.equal(inSight(o, { x: 60, y: 0 }, 0), false);
  assert.equal(inSight(o, { x: 40, y: 0 }, 1), false);
  assert.equal(inSight(o, { x: 28, y: 0 }, 1), true);
  assert.equal(inSight(o, { x: 50, y: 0 }, 1, true), true);
  // (the beam is narrow: off to its side at night, the night's reach)
  const off = (deg: number, d: number) => ({
    x: Math.cos((deg * Math.PI) / 180) * d,
    y: Math.sin((deg * Math.PI) / 180) * d,
  });
  assert.equal(inSight(o, off(40, 50), 1, true), false);
  assert.equal(inSight(o, off(40, 28), 1, true), true);
  // the cone: 70° to a side is in, 80° out, behind out — but within 12 m all round, heard
  assert.equal(inSight(o, off(65, 30), 0), true);
  assert.equal(inSight(o, off(80, 30), 0), false);
  assert.equal(inSight(o, { x: -30, y: 0 }, 0), false);
  assert.equal(inSight(o, { x: -(SIGHT.near - 1), y: 0 }, 1), true);
  // (turned round, they're ahead)
  assert.equal(inSight({ ...o, yaw: Math.PI }, { x: -30, y: 0 }, 0), true);
});
test("(169 phase 3) a call's priority, its units, the response's pay, the radio's lines by state", () => {
  assert.equal(callPriority("hurt", 1), 1);
  assert.equal(callPriority("theft", 2), 2);
  assert.equal(callPriority("officer", 1), 3);
  assert.equal(callPriority("hurt", 4), 3);
  assert.equal(callUnits(3), 2);
  assert.equal(callUnits(1), 1);
  assert.equal(responsePay(30_000, "arrest"), CALL.top);
  assert.equal(responsePay(3 * 60_000, "arrest"), CALL.top - 2 * CALL.aMinute);
  assert.equal(responsePay(60 * 60_000, "ticket"), CALL.least);
  assert.equal(responsePay(10_000, "gone"), 0);
  const call: LawCall = {
    id: "c1",
    kind: "theft",
    uid: 1,
    name: "Bo",
    stars: 2,
    x: 0,
    y: 0,
    level: 0,
    where: "Main Street\x1fRua Principal",
    at: 0,
    by: "",
    priority: 2,
    state: "open",
    takers: [],
  };
  for (const st of ["open", "taken", "scene", "closed"] as const)
    for (const seed of [0, 0.34, 0.67, 0.999]) {
      const [en, pt] = callLine({ ...call, state: st, end: "arrest" }, "Unit 7", seed);
      assert.ok(en.length > 5 && pt.length > 5);
      assert.ok(!/[{}]/.test(en + pt), en + pt);
    }
  assert.match(callLine({ ...call, state: "taken" }, "Unit 7", 0)[0], /10-4, Unit 7 en route/);
  assert.match(callLine({ ...call, state: "closed", end: "gone" }, "", 0.9)[1], /Rua Principal/);
});
test("(169 phase 4) what the townspeople do by the hour; a temper by what they did, the force shown, how many", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 100; i++) seen.add(offenceBy(i / 100, false));
  assert.ok(!seen.has("trespass"), "no trespass by day");
  assert.ok(seen.has("shoplift") && seen.has("brawl") && seen.has("face"));
  assert.equal(offenceBy(0.999, true), "drunk");
  for (const k of OFFENCE_KINDS) assert.ok(OFFENCES[k].crime in CRIMES);
  assert.equal(temperBy(0.1, "vandal", false, 1), "comply");
  assert.equal(temperBy(0.5, "vandal", false, 1), "run");
  assert.equal(temperBy(0.95, "vandal", false, 1), "fight");
  // (armed: fewer give up; a taser shown and a second officer: more do)
  assert.equal(temperBy(0.4, "holdup", false, 1), "run");
  assert.equal(temperBy(0.4, "holdup", true, 2), "comply");
  assert.equal(temperBy(0.75, "holdup", false, 1), "fight");
});
test("(169 phase 5) a tackle: a sprint into a runner's back, near — not head on, not at a walk, not from afar", () => {
  const o = { x: 0, y: 0 };
  const s = { x: 1, y: 0 };
  assert.equal(tackles(o, { x: 5, y: 0 }, s, { x: 4, y: 0 }), true);
  assert.equal(tackles(o, { x: 5, y: 0 }, s, { x: -4, y: 0 }), false, "head on");
  assert.equal(tackles(o, { x: 2, y: 0 }, s, { x: 4, y: 0 }), false, "a jog");
  assert.equal(tackles(o, { x: 5, y: 0 }, s, { x: 1, y: 0 }), false, "they're walking");
  assert.equal(tackles(o, { x: 5, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }), false, "too far");
  assert.equal(CUFF_MS, ARREST.ratchet * 3);
});
test("(169 phase 6) the ladder: what's off it", () => {
  const sus = { stars: 2, armed: false, hands: false, cuffed: false };
  assert.equal(offLadder("taser", sus), null);
  assert.match(offLadder("gun", sus)?.[0] ?? "", /unarmed/);
  assert.equal(offLadder("gun", { ...sus, stars: 3 }), null);
  assert.equal(offLadder("gun", { ...sus, armed: true }), null);
  assert.match(offLadder("gun", { ...sus, armed: true, hands: true })?.[0] ?? "", /surrendered/);
  assert.match(offLadder("taser", { ...sus, cuffed: true })?.[1] ?? "", /algemado/);
  assert.equal(offLadder("taser", { ...sus, hands: true }), null);
});
test("(169 phase 7) the stop: what a tap and a hold do by what the terminal said; what each end pays", () => {
  assert.deepEqual(stopEnds("clean"), ["warn", "ticket"]);
  assert.deepEqual(stopEnds("lamp"), ["ticket", "warn"]);
  assert.deepEqual(stopEnds("drunk"), ["out", "ticket"]);
  assert.equal(stopPay("clean", "warn"), STOP.warn);
  assert.equal(stopPay("clean", "ticket"), 0);
  assert.equal(stopPay("nolicence", "ticket"), STOP.ticket);
  assert.equal(stopPay("stolen", "warn"), 0);
  assert.equal(stopPay("stolen", "ticket"), STOP.soft);
  assert.equal(factBy(0.1), "clean");
  assert.equal(factBy(0.85), "nolicence");
  assert.equal(factBy(0.95), "lamp");
  for (const f of Object.values(STOP_FACTS)) if (f.charge) assert.ok(f.charge in CRIMES);
});
test("(169 phase 8) a PIT is a front quarter on a rear quarter at speed; a strip takes the wheels that cross it", () => {
  const s = { x: 0, z: 0, a: 0, v: 14 };
  // (the officer behind and to the left: their nose by the suspect's left rear)
  assert.equal(pits({ x: -4, z: 1, a: 0, v: 15 }, s), 1);
  assert.equal(pits({ x: -4, z: -1, a: 0, v: 15 }, s), -1);
  assert.equal(pits({ x: -4, z: 0, a: 0, v: 15 }, s), 0, "square on the bumper: a ram, not a PIT");
  assert.equal(pits({ x: -4, z: 1, a: 0, v: 6 }, s), 0, "too slow");
  assert.equal(pits({ x: -1, z: 1, a: 0, v: 15 }, s), 0, "alongside the front");
  assert.equal(pits({ x: -4, z: 1, a: Math.PI, v: 15 }, s), 0, "head on");
  // a strip across the road at x = 1.35: the front wheels on it, the rears not yet
  const st = { id: "s", x: STRIP.base, y: -STRIP.len / 2, a: Math.PI / 2 };
  assert.deepEqual(overStrip(st, s), [true, true, false, false]);
  assert.deepEqual(overStrip(st, { ...s, x: 2 * STRIP.base }), [false, false, true, true]);
  assert.deepEqual(overStrip(st, { ...s, x: 10 }), [false, false, false, false]);
});
test("(169 phase 9) the units' lines: forty and more, each in both tongues, short enough for the wire; a roll picks within the moment", () => {
  const all = Object.values(UNIT_LINES).flat();
  assert.ok(all.length >= 40, `${all.length}`);
  for (const [en, pt] of all) {
    assert.ok(en.length > 3 && pt.length > 3);
    assert.ok(Buffer.byteLength(en) < 120 && Buffer.byteLength(pt) < 120);
  }
  for (const k of Object.keys(UNIT_LINES) as (keyof typeof UNIT_LINES)[]) {
    assert.deepEqual(unitLine(k, 0), UNIT_LINES[k][0]);
    assert.deepEqual(unitLine(k, 0.9999), UNIT_LINES[k][UNIT_LINES[k].length - 1]);
    assert.deepEqual(unitLine(k, 1), UNIT_LINES[k][UNIT_LINES[k].length - 1]);
  }
  assert.ok(UNITS.drive > UNITS.out && UNITS.blockStars > UNITS.gunStars);
});
test("(169 phase 10) the cell's time by stars and priors, to five minutes; the sheet: true charges stick, false ones are the officer's", () => {
  assert.equal(jailMs(1), 30_000);
  assert.equal(jailMs(2, 3), 60_000 + 45_000);
  assert.equal(jailMs(5, 40), JAIL_MAX);
  assert.equal(jailMs(0, -2), 30_000);
  assert.deepEqual(sheetCharges(null, ["hurt", "shots"]), { stick: ["hurt", "shots"], wrong: [] });
  assert.deepEqual(sheetCharges(["shots"], ["hurt", "shots"]), { stick: ["shots"], wrong: [] });
  assert.deepEqual(sheetCharges(["hurt", "robbery", "robbery"], ["hurt"]), { stick: ["hurt"], wrong: ["robbery"] });
  // (none of the true ones ticked: they can't be held on nothing — all of them)
  assert.deepEqual(sheetCharges([], ["hurt"]), { stick: ["hurt"], wrong: [] });
});
test("(169 phase 11) the kit by rank: nothing from the rack for a Cadet, the sidearm from Officer, the shotgun from Sergeant; the fleet by rank; every rank's line and perk said", async () => {
  assert.deepEqual(rackIssue(1), []);
  assert.deepEqual(
    rackIssue(2).map((k) => k.id),
    ["revolver", "r38"],
  );
  assert.deepEqual(
    rackIssue(5).map((k) => k.id),
    ["revolver", "r38", "shotgun", "shell"],
  );
  assert.equal(carRank("sedan"), 1);
  assert.equal(carRank("offroad"), KIT.shotgun);
  assert.equal(carRank("van"), KIT.send);
  assert.equal(carRank(undefined), 1);
  assert.equal(KIT_LINES.length, 5);
  const { JOBS } = await import("./jobs.ts");
  for (const j of Object.values(JOBS).filter((q) => q.id === "police"))
    for (const [en, pt] of j.perks) assert.ok(en.length > 3 && pt.length > 3, "no empty perk");
});
test("(169 phase 13) an arrest's pay shared: all of it the booker's alone; 60/40 with one more; the 40 split between two", () => {
  assert.deepEqual(arrestShares(100, 0), { booker: 100, each: 0 });
  assert.deepEqual(arrestShares(100, 1), { booker: 60, each: 40 });
  assert.deepEqual(arrestShares(100, 2), { booker: 60, each: 20 });
  const s = arrestShares(75, 3);
  assert.equal(s.booker + s.each * 3, 75);
});
test("(169 phase 17) the station's lines: every moment said in both tongues, filled, short enough for the wire", () => {
  for (const k of Object.keys(STATION_LINES) as (keyof typeof STATION_LINES)[])
    for (let i = 0; i < STATION_LINES[k].length; i++) {
      const [en, pt] = stationLine(k, i / STATION_LINES[k].length, {
        calls: 3,
        wanted: 2,
        top: "Somebody Withalongname (5★)",
        crime: "Attacking an officer",
        where: "by the Community Centre on Long Pine Road",
        p: 3,
        n: 24,
        name: "Somebody",
      });
      assert.ok(!/[{}]/.test(en + pt), `${k} ${i} filled`);
      assert.ok(Buffer.byteLength(en) <= 110 && Buffer.byteLength(pt) <= 118, `${k} ${i}: ${en.length}/${pt.length}`);
    }
});
