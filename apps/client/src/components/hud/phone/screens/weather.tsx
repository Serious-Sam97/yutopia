"use client";

import { spHour } from "@yutopia/shared/clock";
import { useEffect, useState } from "react";
import { type Key, useTr } from "@/lib/i18n";
import {
  deg,
  fogLifts,
  night,
  nowOf,
  type WorldWx,
  type WxLook,
  wxHours,
  wxIcon,
  wxTomorrow,
} from "@/world/phone/forecast";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { clockOf, cx, Head, Ic } from "../ui";

// (plan 173 phase 9) Weather — the Store's: the sky now (the room's, an admin's call in it), the next hours and
// tomorrow off plan 65's schedule (world/phone/forecast.ts: the same for everyone), the snow on the ground. Painted on
// a sky of its look; nothing on it to press (Back leaves). A small mark in the status bar while it's installed.

const HOUR = 3_600_000;
const SKY: Record<WxLook, [string, string]> = {
  clear: ["#5aa7e8", "#1f5aa8"],
  cloudy: ["#7d8a99", "#3b4552"],
  rain: ["#56677a", "#232c38"],
  sleet: ["#6c7f8e", "#2c3944"],
  snow: ["#a9b9c9", "#5b6d80"],
  storm: ["#3b3f52", "#12131c"],
  fog: ["#9aa3a8", "#565e63"],
};

export function WeatherApp() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 10_000);
    return () => clearInterval(id);
  }, []);
  if (!ph) return null;
  const wl = w as unknown as WorldWx;
  const st = wl?.room?.state;
  const ms = Date.now();
  const hour = typeof wl?.worldHour === "function" ? wl.worldHour() : spHour(ms);
  const call = st?.weather?.to ? { to: st.weather.to, until: st.weather.until } : undefined;
  const now = nowOf(wl, ms);
  // (an hour an admin set: the labels go by the world's hour, the hours after it)
  const set = !!st?.hourBy;
  const hourAt = (at: number) => (set ? (hour + (at - ms) / HOUR + 24) % 24 : spHour(at));
  // (the hours as the world will have them: the admin's storm and fog calls in them, the world's hour for the fog)
  const hours = wxHours(ms, 8, {
    call,
    stormTo: st?.stormTo,
    stormUntil: st?.stormUntil,
    fogTo: st?.fogTo,
    fogUntil: st?.fogUntil,
    hourOf: (at) => hourAt(at),
  });
  const tom = wxTomorrow(ms);
  const lifts = fogLifts(ms, hour);
  const name = (look: WxLook, h: number) => (look === "clear" && night(h) ? t("wxClearNight") : t(`wx_${look}` as Key));
  const [a, b] = SKY[now.look];
  const fall =
    now.fall > 0.02 && (now.kind === "rain" || now.kind === "snow" || now.kind === "sleet")
      ? ` · ${now.fall > 0.65 ? t("wxHeavy") : now.fall < 0.3 ? t("wxLight") : ""}`.replace(/ · $/, "")
      : "";
  return (
    <>
      <div
        className={s.wxSky}
        style={{ background: `linear-gradient(180deg, ${night(hour) ? "#0d1730" : a}, ${b})` }}
        data-wx-sky={now.look}
      />
      <div className={s.content}>
        <Head title={t("app_weather")} ph={ph} />
        <div className={cx(s.scroll, s.wxScroll)} data-weather={now.look}>
          <div className={s.wxNow}>
            <Ic n={wxIcon(now.look, hour)} size={58} w={1.4} />
            <div>
              <div className={s.wxTemp} data-wx-temp={Math.round(now.temp)}>
                {deg(now.temp)}
              </div>
              <div className={s.wxLook}>
                {name(now.look, hour)}
                {fall}
              </div>
            </div>
          </div>
          {now.snow > 0.05 && (
            <div className={s.sub} style={{ textAlign: "center", marginBottom: 6 }} data-wx-lying>
              {t("wxLying").replace("{n}", String(Math.round(now.snow * 100)))}
            </div>
          )}
          {/* (today's morning fog: when it's gone — not while an admin's fog call holds it) */}
          {!((st?.fogUntil ?? 0) > ms && st?.fogTo) && now.fog > 0.05 && lifts !== null && (
            <div className={s.sub} style={{ textAlign: "center", marginBottom: 6 }} data-wx-lifts={lifts}>
              {t("wxFogLifts").replace("{t}", clockOf(lifts))}
            </div>
          )}
          {call && (call.until ?? 0) > ms && (
            <div className={s.sub} style={{ textAlign: "center", marginBottom: 6 }} data-wx-called>
              {t("wxCalled").replace("{t}", clockOf(hourAt(call.until ?? ms)))}
            </div>
          )}
          <div className={s.sec}>{t("wxHours")}</div>
          <div className={s.wxHours} data-wx-hours>
            {hours.map((x) => (
              <div key={x.at} className={s.wxHour} data-wx-hour={x.look}>
                <span>{clockOf(hourAt(x.at)).replace(/:\d\d$/, "")}</span>
                <Ic n={wxIcon(x.look, hourAt(x.at))} size={20} />
                <b>{deg(x.temp)}</b>
              </div>
            ))}
          </div>
          <div className={s.sec}>{t("wxTomorrow")}</div>
          <div className={s.wxDay} data-wx-tomorrow={tom.look}>
            <Ic n={wxIcon(tom.look)} size={30} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className={s.nm}>{name(tom.look, 12)}</div>
              <div className={s.sub} style={{ whiteSpace: "normal" }}>
                {[
                  t("wxLoHi")
                    .replace("{lo}", String(Math.round(tom.lo)))
                    .replace("{hi}", String(Math.round(tom.hi))),
                  tom.wetHours >= 1 ? t("wxWetHours").replace("{n}", String(tom.wetHours)) : t("wxDry"),
                  tom.fog ? t("wxFogMorning").replace("{fog}", t(`wxFog_${tom.fog}`)) : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
