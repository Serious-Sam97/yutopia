import assert from "node:assert/strict";
import test from "node:test";
import { BUILDINGS, DEPOT } from "./grounds.ts";
import { JOBS } from "./jobs.ts";
import { CARGO, kindsAt, loadLine, loadSize, meter, payFor, priceOf, warmth } from "./transport.ts";

// Transport's sums (docs/plan/145-transport.md): the depot where it hires, the kinds by rank, the pay rules.

test("Transport hires at the depot's window, the depot a building on the Grounds", () => {
  const p = JOBS.transport.place;
  assert.ok(p);
  assert.equal(p.x, DEPOT.window.x);
  assert.equal(p.y, DEPOT.window.z);
  const d = BUILDINGS.find((b) => b.key === "depot");
  assert.ok(d, "the depot on the Grounds");
  assert.ok(p.y > DEPOT.z1 && p.y - DEPOT.z1 < 2, "the window just out from its south wall");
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
  assert.equal(meter(0), 3);
  assert.equal(meter(1000), 15);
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
