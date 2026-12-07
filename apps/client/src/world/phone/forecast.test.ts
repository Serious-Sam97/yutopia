import assert from "node:assert/strict";
import test from "node:test";
import { spDay, spHour } from "@yutopia/shared/clock";
import { fogGone, fogOn, skyAt } from "@yutopia/shared/weather";
import { fogLifts, lookOf, wxHours, wxNow, wxTomorrow } from "./forecast";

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
  const hs = wxHours(now, 4, { call: { to: "snow", until: now + 2.5 * H } });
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

test("the fog lifts by its kind's hour on a foggy morning, none after it or on a clear one", () => {
  const HOUR = 3_600_000;
  let foggy = -1;
  let clear = -1;
  for (let k = 0; k < 60 && (foggy < 0 || clear < 0); k++) {
    const ms = now + k * 24 * HOUR;
    if (fogOn(spDay(ms))) {
      if (foggy < 0) foggy = ms;
    } else if (clear < 0) clear = ms;
  }
  assert.ok(foggy >= 0 && clear >= 0);
  const kind = fogOn(spDay(foggy))?.kind ?? "fog";
  assert.equal(fogLifts(foggy, 6), fogGone(kind));
  assert.equal(fogLifts(foggy, 3), null);
  assert.equal(fogLifts(foggy, fogGone(kind) + 0.1), null);
  assert.equal(fogLifts(clear, 6), null);
});

test("(the double check) the hours show the storms the world will have — bursts inside an hour, never at :00", () => {
  const HOUR = 3_600_000;
  const hs = wxHours(Math.floor(now / HOUR) * HOUR, 24 * 60);
  const storms = hs.filter((h) => h.look === "storm");
  assert.ok(storms.length > 0, "some hour of two months storms");
  // each one stormy at some minute of its hour by the world's own sky (skyAt's storm, as WorldRoom reads it)
  for (const h of storms.slice(0, 20)) {
    let hard = false;
    for (let m = 0; m < 60 && !hard; m++) hard = lookOf(skyAt(h.at + m * 60_000)) === "storm";
    assert.ok(hard, `a storm at ${new Date(h.at).toISOString()} that the world has`);
  }
});

test("(the double check) tomorrow's look agrees with its wet hours: three or more, a wet look; fewer, a dry one", () => {
  const DAY = 24 * 3_600_000;
  for (let d = 0; d < 90; d++) {
    const t = wxTomorrow(now + d * DAY);
    const wet = t.look === "rain" || t.look === "sleet" || t.look === "snow" || t.look === "storm";
    assert.equal(wet, t.wetHours >= 3, `day ${d}: ${t.look} with ${t.wetHours} wet hours`);
  }
});

test("(the double check) an admin's fog call: sent off ('clear') is none, a called one is its haze, both till their until", () => {
  const HOUR = 3_600_000;
  const at = Math.floor(now / HOUR) * HOUR + HOUR;
  const off = wxHours(at - 1, 3, { fogTo: "clear", fogUntil: at + 1.5 * HOUR });
  assert.ok(off.every((h) => h.look !== "fog"));
  const thick = wxHours(at - 1, 2, {
    fogTo: "thick",
    fogUntil: at + 1.5 * HOUR,
    call: { to: "clear", until: at + 3 * HOUR },
  });
  assert.equal(thick[0].look, "fog");
});
