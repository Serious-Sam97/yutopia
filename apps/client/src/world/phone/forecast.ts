import { SP_OFFSET_H, spDay, spHour } from "@yutopia/shared/clock";
import {
  calledSky,
  FOG_KINDS,
  type FogKind,
  fogAt,
  fogGone,
  fogOf,
  fogOn,
  type Sky,
  type SkyKind,
  STORM_WINDOW_MS,
  skyAt,
  stormIn,
  thunderOf,
  type WeatherCall,
} from "@yutopia/shared/weather";
import type { IconName } from "@/components/hud/phone/ui";

// (plan 173 phase 9) The Weather app's forecast: plan 65's schedule is a function of the clock (shared weather.ts
// skyAt, the same for everyone), so the next hours and tomorrow are read off it; an admin's call holds till its
// `until`. Now is the room's own (eased, the call in it); the dev page has no room — the schedule's then. An hour is
// read as the world reads it (WorldRoom weather / fogTick): its storm the schedule's burst in it (6–14 min inside the
// hour: never at :00) or an admin's storm call; its fog the day's at the world's hour, or an admin's fog call, thinned
// by the storm; the weather call doesn't touch the fog.

/** What a forecast line shows: a storm and the fog are their own looks. */
export type WxLook = SkyKind | "storm" | "fog";
export interface WxNow {
  look: WxLook;
  kind: SkyKind;
  temp: number;
  fall: number;
  /** the morning's fog now, 0 … 1 */
  fog: number;
  /** lying snow, 0 … 1 */
  snow: number;
}
export interface WxHour {
  at: number;
  look: WxLook;
  temp: number;
  fall: number;
}
export interface WxDay {
  look: WxLook;
  lo: number;
  hi: number;
  /** its morning fog (shared fogOn), if any */
  fog: "mist" | "fog" | "thick" | null;
  /** hours it comes down, of the day's waking ones (7:00–22:00) */
  wetHours: number;
}

/** The room's weather as the phone reads it (state.weather + the storm, the fog). */
export interface RoomWx {
  kind?: string;
  temp?: number;
  fall?: number;
  cloud?: number;
  thunder?: number;
  snow?: number;
  to?: string;
  until?: number;
}

const HOUR = 3_600_000;

/** A sky's look: a storm while it comes down hard in one, the fog while it's thick enough to see. */
export function lookOf(sky: Pick<Sky, "kind" | "fall" | "thunder" | "storm">, fog = 0): WxLook {
  if (sky.fall > 0.2 && (sky.storm > 0.35 || sky.thunder > 0.3)) return "storm";
  if (fog > 0.35 && sky.kind !== "rain" && sky.kind !== "snow" && sky.kind !== "sleet") return "fog";
  return sky.kind;
}

/** What an admin called, as the room carries it: the sky, the storm, the fog — each till its `until` — and the
 *  world's hour at a moment (an hour an admin set runs on from it). */
export interface Calls {
  call?: { to?: string; until?: number };
  stormTo?: number;
  stormUntil?: number;
  fogTo?: string;
  fogUntil?: number;
  hourOf?: (ms: number) => number;
}

/** The sky at `ms` as it'll be: the schedule's, or an admin's call while it holds. */
export function skyThen(ms: number, call?: { to?: string; until?: number }): Sky {
  const base = skyAt(ms);
  if (call?.to && (call.until ?? 0) > ms) return calledSky(call.to as WeatherCall, base);
  return base;
}

/** The hour from `at` (on the hour) as the world will have it: its sky, its storm at its height, its fog. */
export function hourSky(at: number, c: Calls = {}): { sky: Sky; fog: number } {
  let sky = skyThen(at, c.call);
  const called = !!c.call?.to && (c.call.until ?? 0) > at;
  if ((c.stormTo ?? -1) >= 0 && (c.stormUntil ?? 0) > at) {
    const storm = c.stormTo as number;
    sky = { ...sky, storm, thunder: thunderOf(sky.kind, storm, sky.temp) };
  } else if (!called) {
    // (the schedule's storm in this hour, at its height: its middle)
    const w = Math.floor(at / STORM_WINDOW_MS);
    const s = stormIn(w);
    if (s) {
      const peak = skyAt(w * STORM_WINDOW_MS + (s.from + s.to) / 2);
      if (peak.storm > sky.storm)
        sky = { ...sky, storm: peak.storm, thunder: peak.thunder, fall: Math.max(sky.fall, peak.fall) };
    }
  }
  const fogged =
    c.fogTo && (c.fogUntil ?? 0) > at
      ? // (sent off is "clear": none — any other word the world doesn't know, none too)
        fogOf(FOG_KINDS.includes(c.fogTo as FogKind) ? (c.fogTo as FogKind) : null)
      : fogAt(spDay(at), c.hourOf ? c.hourOf(at) : spHour(at));
  return { sky, fog: fogged.haze * (1 - sky.storm) };
}

/** Now: the room's (the call in it), or the schedule's. */
export function wxNow(ms: number, room?: RoomWx | null, storm = 0, fog = 0): WxNow {
  if (room?.kind) {
    const sky = {
      kind: room.kind as SkyKind,
      fall: room.fall ?? 0,
      thunder: room.thunder ?? 0,
      storm,
    };
    return {
      look: lookOf(sky, fog),
      kind: sky.kind,
      temp: room.temp ?? 0,
      fall: sky.fall,
      fog,
      snow: room.snow ?? 0,
    };
  }
  const sky = skyThen(ms);
  const f = fogAt(spDay(ms), spHour(ms)).haze * (1 - sky.storm);
  return { look: lookOf(sky, f), kind: sky.kind, temp: sky.temp, fall: sky.fall, fog: f, snow: 0 };
}

/** The next `n` hours, each on the hour after now. */
export function wxHours(ms: number, n = 8, c: Calls = {}): WxHour[] {
  const first = Math.ceil(ms / HOUR) * HOUR;
  const out: WxHour[] = [];
  for (let k = 0; k < n; k++) {
    const at = first + k * HOUR;
    const { sky, fog } = hourSky(at, c);
    out.push({ at, look: lookOf(sky, fog), temp: sky.temp, fall: sky.fall });
  }
  return out;
}

const WET: WxLook[] = ["rain", "sleet", "snow", "storm"];

/** Tomorrow (São Paulo's next day): what it mostly does while people are up — a wet look when it comes down three
 *  hours or more (the commonest of them, a storm counting most), else the commonest dry one —, its coldest and
 *  warmest, its morning fog. */
export function wxTomorrow(ms: number): WxDay {
  const day = spDay(ms) + 1;
  // (its midnight: spDay counts days of ms/HOUR + SP_OFFSET_H)
  const at0 = (day * 24 - SP_OFFSET_H) * HOUR;
  const count = new Map<WxLook, number>();
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  let wetHours = 0;
  for (let h = 0; h < 24; h++) {
    const { sky } = hourSky(at0 + h * HOUR);
    lo = Math.min(lo, sky.temp);
    hi = Math.max(hi, sky.temp);
    if (h < 7 || h > 22) continue;
    const look = lookOf(sky);
    if (WET.includes(look)) wetHours++;
    count.set(look, (count.get(look) ?? 0) + (look === "storm" ? 3 : 1));
  }
  const wet = wetHours >= 3;
  let look: WxLook = wet ? "rain" : "cloudy";
  let best = -1;
  for (const [k, v] of count)
    if (WET.includes(k) === wet && v > best) {
      best = v;
      look = k;
    }
  return { look, lo, hi, fog: fogOn(day)?.kind ?? null, wetHours };
}

/** (plan 173: "the fog and when it lifts") The hour today's morning fog is gone by, while it's still to come or
 *  lying (`hour` the world's: an hour an admin set brings that morning with it), else null. */
export function fogLifts(ms: number, hour: number): number | null {
  const m = fogOn(spDay(ms));
  if (!m) return null;
  const gone = fogGone(m.kind);
  return hour >= 4 && hour < gone ? gone : null;
}

// ── as the phone shows it ──
type RoomState = {
  weather?: RoomWx;
  storm?: number;
  fog?: number;
  hourBy?: string;
  stormTo?: number;
  stormUntil?: number;
  fogTo?: string;
  fogUntil?: number;
};
/** what the phone reads off the world: its room's state, its hour */
export type WorldWx = { room?: { state?: RoomState } | null; worldHour?: () => number } | null | undefined;

export const night = (h: number) => h < 6 || h >= 19;
/** a look's icon (a clear night's the moon) */
export const wxIcon = (look: WxLook, h = 12): IconName =>
  look === "clear" ? (night(h) ? "moon" : "sun") : look === "cloudy" ? "cloud" : look;
/** °C, whole (no "-0°") */
export const deg = (c: number) => `${Math.round(c) || 0}°`;

/** The sky now, as the phone reads it (the status bar's mark, the app's top). */
export function nowOf(w: WorldWx, ms = Date.now()): WxNow {
  const st = w?.room?.state;
  return wxNow(ms, st?.weather ?? null, st?.storm ?? 0, st?.fog ?? 0);
}
