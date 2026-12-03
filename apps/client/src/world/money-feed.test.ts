import assert from "node:assert/strict";
import { test } from "node:test";
import { FEED_MAX, FEED_MS, moneyLines, stack, xpLine } from "./money-feed";

// (docs/plan/150-jobs-core-quality.md, phase 9) The counter under the clock: each side of a move its own line (an ATM's
// cash in and bank out both — they summed to nothing before), stacked newest first, at most FEED_MAX, gone after
// FEED_MS; a job's XP its chip.

test("the counter: per-side lines with a short reason, stacked newest first, capped, timed out", () => {
  const atm = moneyLines({ cash: 300, bank: 700, d: { cash: 300, bank: -300 }, why: "atm" }, false, 1000);
  assert.deepEqual(
    atm.map((l) => [l.side, l.n]),
    [
      ["cash", 300],
      ["bank", -300],
    ],
    "both sides of an ATM move",
  );
  assert.ok(
    atm.every((l) => l.why.length > 0 && l.why.length <= 22),
    "a short reason",
  );
  const pay = moneyLines({ cash: 300, bank: 815, d: { cash: 0, bank: 115 }, why: "pay:transport" }, true, 2000);
  assert.equal(pay.length, 1, "only the side that moved");
  assert.ok(pay[0].why.includes("Transporte"), `in Portuguese: ${pay[0].why}`);
  let s = stack([], atm, 1000);
  s = stack(s, pay, 2000);
  assert.equal(s[0].side, "bank");
  assert.equal(s[0].n, 115, "the newest on top");
  assert.equal(s.length, 3, "deltas stack, none overwritten");
  // more than the stack holds: the oldest go
  for (let i = 0; i < 6; i++)
    s = stack(s, moneyLines({ cash: 0, bank: 0, d: { cash: i + 1, bank: 0 } }, false, 3000), 3000);
  assert.equal(s.length, FEED_MAX);
  assert.equal(s[0].n, 6);
  // past their time: gone
  assert.equal(stack(s, [], 3000 + FEED_MS).length, 0);
  // no move, no line
  assert.deepEqual(moneyLines({ cash: 1, bank: 1 }, false, 0), []);
  // XP: a chip with the job's name; none for nothing
  const x = xpLine("builder", 12, false, 0);
  assert.equal(x?.side, "xp");
  assert.equal(x?.why, "Builder");
  assert.equal(xpLine("builder", 0, false, 0), null);
});
