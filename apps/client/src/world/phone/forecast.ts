import { SP_OFFSET_H, spDay, spHour } from "@yutopia/shared/clock";
import {
  calledSky,
  fogAt,
  fogOn,
  type Sky,
  type SkyKind,
  skyAt,
  stormAt,
  type WeatherCall,
} from "@yutopia/shared/weather";
import type { IconName } from "@/components/hud/phone/ui";

// (plan 173 phase 9) The Weather app's forecast: plan 65's schedule is a function of the clock (shared weather.ts
// skyAt, the same for everyone), so the next hours and tomorrow are read off it; an admin's call holds till its
// `until`. Now is the room's own (eased, the call in it); the dev page has no room — the schedule's then.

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

/** The sky at `ms` as it'll be: the schedule's, or an admin's call while it holds. */
export function skyThen(ms: number, call?: { to?: string; until?: number }): Sky {
  const base = skyAt(ms);
  base.storm = base.fall > 0 ? stormAt(ms) : 0;
  if (call?.to && (call.until ?? 0) > ms) return calledSky(call.to as WeatherCall, base);
  return base;
}

/** Now: the room's (the call already in it), or the schedule's. */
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
  const f = fogAt(spDay(ms), spHour(ms)).haze;
  return { look: lookOf(sky, f), kind: sky.kind, temp: sky.temp, fall: sky.fall, fog: f, snow: 0 };
}

/** The next `n` hours, each on the hour after now. */
export function wxHours(ms: number, n = 8, call?: { to?: string; until?: number }): WxHour[] {
  const first = Math.ceil(ms / HOUR) * HOUR;
  const out: WxHour[] = [];
  for (let k = 0; k < n; k++) {
    const at = first + k * HOUR;
    const sky = skyThen(at, call);
    const fog = call?.to && (call.until ?? 0) > at ? 0 : fogAt(spDay(at), spHour(at)).haze;
    out.push({ at, look: lookOf(sky, fog), temp: sky.temp, fall: sky.fall });
  }
  return out;
}

const WET: SkyKind[] = ["rain", "sleet", "snow"];

/** Tomorrow (São Paulo's next day): what it mostly does while people are up (a wet look wins over a dry one when it
 *  comes down three hours or more), its coldest and warmest, its morning fog. */
export function wxTomorrow(ms: number): WxDay {
  const day = spDay(ms) + 1;
  // (its midnight: spDay counts days of ms/HOUR + SP_OFFSET_H)
  const at0 = (day * 24 - SP_OFFSET_H) * HOUR;
  const count = new Map<WxLook, number>();
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  let wetHours = 0;
  for (let h = 0; h < 24; h++) {
    const sky = skyThen(at0 + h * HOUR);
    lo = Math.min(lo, sky.temp);
    hi = Math.max(hi, sky.temp);
    if (h < 7 || h > 22) continue;
    const look = lookOf(sky);
    if (WET.includes(sky.kind)) wetHours++;
    count.set(look, (count.get(look) ?? 0) + (look === "storm" ? 3 : WET.includes(look as SkyKind) ? 2 : 1));
  }
  let look: WxLook = "clear";
  let best = -1;
  for (const [k, v] of count)
    if (v > best) {
      best = v;
      look = k;
    }
  if (wetHours < 3 && (look === "rain" || look === "sleet" || look === "snow")) look = "cloudy";
  return { look, lo, hi, fog: fogOn(day)?.kind ?? null, wetHours };
}

// ── as the phone shows it ──
type RoomState = {
  weather?: RoomWx;
  storm?: number;
  fog?: number;
  hourBy?: string;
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
