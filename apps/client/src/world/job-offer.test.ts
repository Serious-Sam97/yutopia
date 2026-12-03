import assert from "node:assert/strict";
import test from "node:test";
import { JOB_IDS, JOBS, type JobState, RANK_XP } from "@yutopia/shared/jobs";
import { offerOf } from "./job-offer";

const st = (job: JobState["job"], xp: number, hired: boolean): JobState => ({ job, xp, hired, onDuty: false });

test("every job's offer: five ranks with their XP, pay over the first, what each opens", () => {
  for (const id of JOB_IDS) {
    const o = offerOf(id, [], false);
    assert.equal(o.name, JOBS[id].name[0]);
    assert.equal(o.blurb, JOBS[id].blurb[0]);
    assert.equal(o.ranks.length, 5);
    assert.deepEqual(
      o.ranks.map((r) => r.xp),
      [...RANK_XP],
    );
    assert.equal(o.ranks[0].pay, "Base pay");
    assert.equal(o.ranks[1].pay, "+15% pay");
    assert.equal(o.ranks[4].pay, "+80% pay");
    // (new: the first rank's mine, none passed, no kept rank)
    assert.deepEqual(
      o.ranks.map((r) => r.mine),
      [true, false, false, false, false],
    );
    assert.equal(o.you, null);
    assert.equal(o.blocked, null);
    for (const [i, r] of o.ranks.entries()) {
      assert.equal(r.title, JOBS[id].ranks[i][0]);
      assert.equal(r.opens, !!JOBS[id].perks[i][0]);
      if (!r.opens) assert.equal(r.perk, "Only the pay");
    }
  }
});

test("Transport in Portuguese: the depot's window, its perks, the pay words", () => {
  const o = offerOf("transport", [], true);
  assert.equal(o.name, "Transporte");
  assert.equal(o.place, "janela do depósito");
  assert.equal(o.ranks[1].title, "Motorista");
  assert.equal(o.ranks[1].perk, "Cargas");
  assert.equal(o.ranks[2].pay, "+30% de pagamento");
  assert.equal(o.ranks[4].perk, "Só o pagamento");
  assert.ok(o.rules[0].includes("janela do depósito"));
});

test("a returner: the rank kept, XP towards the next", () => {
  const o = offerOf("builder", [st("builder", 350, false)], false);
  assert.deepEqual(o.you, { rank: 3, title: "Builder", xp: 350, next: 700, progress: 50 / 400 });
  assert.deepEqual(
    o.ranks.map((r) => [r.passed, r.mine]),
    [
      [true, false],
      [true, false],
      [false, true],
      [false, false],
      [false, false],
    ],
  );
  assert.equal(o.blocked, null);
  // (held once, no XP: as new)
  assert.equal(offerOf("builder", [st("builder", 0, false)], false).you, null);
  // (the top rank: no next)
  assert.equal(offerOf("builder", [st("builder", 9000, false)], false).you?.next, null);
});

test("police × criminal: the other held blocks the hire, with its name; the rule shown only on those two", () => {
  const o = offerOf("criminal", [st("police", 120, true)], false);
  assert.equal(o.blocked?.why, "apart");
  assert.ok(o.blocked?.text.includes("Police"));
  assert.ok(o.rules.some((r) => r.includes("never both")));
  // (police held but quit: free again)
  assert.equal(offerOf("criminal", [st("police", 120, false)], false).blocked, null);
  // (transport doesn't mention it)
  assert.ok(!offerOf("transport", [st("police", 0, true)], false).rules.some((r) => r.includes("never both")));
  // (already hired there)
  assert.equal(offerOf("transport", [st("transport", 0, true)], false).blocked?.why, "held");
});
