import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  bonusFor,
  DEFAULT_ECONOMY,
  detailName,
  dutyOf,
  dutyWire,
  fmtMoney,
  parseEconomy,
  JOBS,
  payAt,
  RANK_BONUS,
  RANK_XP,
  rankOf,
  rankProgress,
  whyName,
} from "./jobs.ts";

// The jobs' ground (docs/plan/144-the-jobs.md): ranks, pay, the money's look, the economy's settings read safely.

test("five ranks by XP, the progress through each, the pay by RANK_PAY (plan 150 F3a)", () => {
  assert.deepEqual([0, 99, 100, 299, 300, 700, 1499, 1500, 99999].map(rankOf), [1, 1, 2, 2, 3, 4, 4, 5, 5]);
  assert.equal(rankProgress(50), 0.5);
  assert.equal(rankProgress(RANK_XP[4] + 10), 1);
  assert.equal(payAt(100, 1), 100);
  assert.equal(payAt(100, 2), 115);
  assert.equal(payAt(100, 5), 180);
  assert.equal(payAt(100, 3, 1.5), 195);
  // (a jump of two ranks pays both bonuses)
  assert.equal(bonusFor(1, 3), RANK_BONUS[1] + RANK_BONUS[2]);
  assert.equal(bonusFor(2, 2), 0);
  assert.equal(bonusFor(4, 5, 2), RANK_BONUS[4] * 2);
  // (every job's five ranks have a perk line, en and pt)
  for (const j of Object.values(JOBS)) assert.equal(j.perks.length, 5, j.id);
  assert.equal(payAt(100, 1, 0), 0);
});

test("§ with thousands, a minus sign; the statement's words", () => {
  assert.equal(fmtMoney(1234567), "§1,234,567");
  assert.equal(fmtMoney(-250), "−§250");
  assert.equal(whyName("pay:detective"), "Pay · Detective");
  assert.equal(whyName("rank:police", true), "Promoção · Polícia");
  assert.equal(whyName("atm"), "ATM");
  assert.equal(whyName("something-new"), "something-new");
  // (plan 150: every why the server writes reads as words)
  assert.equal(whyName("build:back"), "Building, refund");
  assert.equal(whyName("builder:post:back", true), "Contrato, devolvido");
  assert.equal(whyName("shop:planks", true), "Ferragens · tábuas");
  assert.equal(whyName("drop:back"), "Dropped cash, back");
  assert.equal(detailName("case:c12", true), "Caso resolvido");
  assert.equal(detailName("arrest:Bia"), "Arrest · Bia");
  assert.equal(detailName("from Bia", true), "de Bia");
  assert.equal(detailName("§1,200 hot", true), "§1,200 sujo");
  assert.equal(detailName("Long Pine Road"), "Long Pine Road");
  assert.equal(detailName(null), "");
});

test("the API's copy of the default economy is the shared one (apps/api tests/Fixtures; MoneyTest cleans it)", () => {
  const file = new URL("../../../apps/api/tests/Fixtures/economy-defaults.json", import.meta.url);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), DEFAULT_ECONOMY);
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
