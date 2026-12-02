import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_ECONOMY,
  dutyOf,
  dutyWire,
  fmtMoney,
  parseEconomy,
  payAt,
  RANK_XP,
  rankOf,
  rankProgress,
  whyName,
} from "./jobs.ts";

// The jobs' ground (docs/plan/144-the-jobs.md): ranks, pay, the money's look, the economy's settings read safely.

test("five ranks by XP, the progress through each, the pay +10% a rank", () => {
  assert.deepEqual([0, 99, 100, 299, 300, 700, 1499, 1500, 99999].map(rankOf), [1, 1, 2, 2, 3, 4, 4, 5, 5]);
  assert.equal(rankProgress(50), 0.5);
  assert.equal(rankProgress(RANK_XP[4] + 10), 1);
  assert.equal(payAt(100, 1), 100);
  assert.equal(payAt(100, 5), 140);
  assert.equal(payAt(100, 3, 1.5), 180);
  assert.equal(payAt(100, 1, 0), 0);
});

test("§ with thousands, a minus sign; the statement's words", () => {
  assert.equal(fmtMoney(1234567), "§1,234,567");
  assert.equal(fmtMoney(-250), "−§250");
  assert.equal(whyName("pay:detective"), "Pay · Detective");
  assert.equal(whyName("rank:police", true), "Promoção · Polícia");
  assert.equal(whyName("atm"), "ATM");
  assert.equal(whyName("something-new"), "something-new");
});

test("on duty on the wire: only hired and on duty", () => {
  const w = dutyWire([
    { job: "transport", xp: 0, hired: true, onDuty: true },
    { job: "police", xp: 0, hired: true, onDuty: false },
    { job: "detective", xp: 0, hired: false, onDuty: true },
    { job: "builder", xp: 0, hired: true, onDuty: true },
  ]);
  assert.equal(w, "transport,builder");
  assert.deepEqual(dutyOf(`${w},pilot`), ["transport", "builder"]);
  assert.deepEqual(dutyOf(""), []);
});

test("the economy as stored: missing fields the defaults, every number in bounds, costs off", () => {
  assert.deepEqual(parseEconomy(null), DEFAULT_ECONOMY);
  assert.deepEqual(parseEconomy("nonsense"), DEFAULT_ECONOMY);
  const e = parseEconomy({ pay: { police: 9, transport: "x" }, drop: { share: -1 }, costs: { clinic: { on: true } } });
  assert.equal(e.pay.police, 5);
  assert.equal(e.pay.transport, 1);
  assert.equal(e.drop.share, 0);
  assert.equal(e.drop.on, true);
  assert.deepEqual(e.costs.clinic, { on: true, fee: 100 });
  assert.equal(e.costs.build.on, false);
  assert.equal(e.costs.shops.on, false);
});
