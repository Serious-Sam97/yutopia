import assert from "node:assert/strict";
import test from "node:test";
import { hotwire, wiredNow, wireNow } from "./crime-keys";
import { HOTWIRE_BEATS, HOTWIRE_MS } from "./crime-math";
import { hud } from "./store";

// (plan 153 phase 4) The hotwire at the wheel: three beats, let go drops back to the beat's start, and the car stays
// dead till the server's word (its `wired`), not when the ring fills.

const self = (picked: string[], wired: string[] = []) =>
  hud.set({ crime: { hot: 0, order: "o1", bag: null, picked, wired } });

test("held through its beats; let go, back to where the beat began; dead till the server says it's wired", () => {
  self(["car1"]);
  const sent: string[] = [];
  const send = (id: string) => sent.push(id);
  // (the wires stripped)
  assert.equal(hotwire("car1", true, 0.5, send), true);
  assert.equal(wireNow.beat, "strip");
  // (into the first cough, then let go: back to its start)
  hotwire("car1", true, (HOTWIRE_BEATS[0] * HOTWIRE_MS) / 1000 - 0.5 + 0.2, send);
  assert.equal(wireNow.beat, "cough1");
  hotwire("car1", false, 0.05, send);
  assert.ok(Math.abs((hud.get().crimeWire ?? 0) - HOTWIRE_BEATS[0]) < 0.03, `${hud.get().crimeWire}`);
  // (held on to the end: asked of the server — and still no start)
  assert.equal(hotwire("car1", true, HOTWIRE_MS / 1000, send), true);
  assert.deepEqual(sent, ["car1"]);
  assert.equal(hotwire("car1", true, 0.1, send), true, "dead till the server's word");
  // (its word: wired — it starts as any car)
  self(["car1"], ["car1"]);
  wiredNow(["car1"], ["car1"]);
  assert.equal(hotwire("car1", true, 0.1, send), false);
});

test("a car not picked by me isn't mine to wire", () => {
  self([]);
  assert.equal(
    hotwire("car2", true, 1, () => {}),
    false,
  );
});
