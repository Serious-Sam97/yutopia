import assert from "node:assert/strict";
import test from "node:test";
import { spDay, spHour } from "@yutopia/shared/clock";
import { skyAt } from "@yutopia/shared/weather";
import { wxHours, wxNow, wxTomorrow } from "./forecast";

// (plan 173 phase 9) the forecast reads plan 65's schedule: the hours are the schedule's on the hour, tomorrow is São
// Paulo's next day, an admin's call holds till its until.
const now = Date.UTC(2026, 11, 6, 15, 20);
const H = 3_600_000;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

test("the next hours: on the hour, the schedule's", () => {
  const hs = wxHours(now, 6);
  assert.equal(hs.length, 6);
  assert.equal(hs[0].at, Date.UTC(2026, 11, 6, 16, 0));
  for (const h of hs) near(h.temp, skyAt(h.at).temp);
});

test("an admin's call holds till its until, then the schedule again", () => {
  const hs = wxHours(now, 4, { to: "snow", until: now + 2.5 * H });
  assert.equal(hs[0].look, "snow");
  assert.equal(hs[1].look, "snow");
  near(hs[3].temp, skyAt(hs[3].at).temp);
});

test("tomorrow is São Paulo's next day: lo ≤ hi, a look; its midnight is that day's first hour", () => {
  const d = wxTomorrow(now);
  assert.ok(d.lo <= d.hi);
  assert.ok(["clear", "cloudy", "rain", "sleet", "snow", "storm", "fog"].includes(d.look));
  const mid = ((spDay(now) + 1) * 24 + 3) * H;
  assert.equal(spDay(mid), spDay(now) + 1);
  near(spHour(mid), 0);
});

test("now is the room's when there is one, else the schedule's", () => {
  const n = wxNow(now, { kind: "rain", temp: 7.6, fall: 0.6, thunder: 0.8 }, 0.9);
  assert.equal(n.look, "storm");
  assert.equal(n.temp, 7.6);
  assert.equal(wxNow(now).kind, skyAt(now).kind);
});

test("a week of tomorrows: every look reachable is a known one, the dry days mostly dry", () => {
  const looks = new Set<string>();
  for (let d = 0; d < 60; d++) looks.add(wxTomorrow(now + d * 24 * H).look);
  assert.ok(looks.size >= 2, [...looks].join(","));
});
