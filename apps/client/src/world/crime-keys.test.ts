import assert from "node:assert/strict";
import test from "node:test";
import { hotwire, wireFelt } from "./crime-keys";
import { hud } from "./store";

// (plan 170 phase 8) The hot-wire at the wheel: dead till the server says it's wired; the card follows the server's
// word — a spark, the pair found (an immobiliser's blink first on a new car), taps landed, a flood, it caught.

const self = (picked: string[], wired: string[] = []) =>
  hud.set({ crime: { hot: 0, order: "o1", bag: null, picked, wired } });
const send = () => {};
const card = () => hud.get().crimeWire;

test("under the dash: a spark, the pair, the taps, a flood — and dead till the server's word", () => {
  self(["car1"]);
  assert.equal(hotwire("car1", send), true);
  assert.equal(card()?.stage, "find");
  wireFelt({ id: "car1", spark: true });
  assert.ok((card()?.sparkAt ?? 0) > 0 && card()?.sel.length === 0);
  // (someone else's car's word isn't mine)
  wireFelt({ id: "car9", start: 0, coughs: [100, 200] });
  assert.equal(card()?.stage, "find");
  // the pair found on a new car: the blink first, three coughs to tap
  wireFelt({ id: "car1", start: 2500, coughs: [1100, 2300, 3500], blink: 2500 });
  assert.equal(card()?.stage, "blink");
  assert.equal(card()?.need, 3);
  wireFelt({ id: "car1", taps: 1 });
  assert.equal(card()?.taps, 1);
  wireFelt({ id: "car1", flood: 4000, start: 4000, coughs: [1100, 2300, 3500] });
  assert.equal(card()?.stage, "flood");
  assert.equal(card()?.taps, 0);
  wireFelt({ id: "car1", taps: 3, done: true });
  assert.equal(card()?.stage, "done");
  assert.equal(hotwire("car1", send), true, "dead till the server's word");
  self(["car1"], ["car1"]);
  assert.equal(hotwire("car1", send), false);
  assert.equal(card(), null);
});

test("a car not picked by me isn't mine to wire", () => {
  self([]);
  assert.equal(hotwire("car2", send), false);
});
