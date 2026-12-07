"use client";

import { FLATS, type MyCar, PART, parseDamage } from "@yutopia/shared/car";
import { useEffect, useState } from "react";
import { type Key, useTr } from "@/lib/i18n";
import { useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx, Head, Ic, Wallpaper } from "../ui";
import { distLabel } from "./gps";

// (plan 173 phase 10) Car — the Store's: my own cars as the server tells them ("car:mine", asked while it's open — the
// server answers for mine alone): where it is (how far, which way) and the route to it (Maps), locked or not (the fob
// reaches 8 m: the server says "too far" else), its alarm (silenced from anywhere), its state (fuel, the body, the
// tyres, the glass, the engine, a fire) and "flash the lights" to find it (three blinks and a tap of the horn).

const DIRS = ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const;
/** which way from me (north is −y on the Grounds) */
const dirTo = (dx: number, dy: number) => DIRS[(Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8];

/** What's wrong with it, in a few words (each a key). */
function wrongs(dmg: string): { body: number; flats: number; glass: boolean; engine: boolean; fire: number } {
  const d = parseDamage(dmg);
  const body = d.zones.reduce((a, b) => a + b, 0) / Math.max(1, d.zones.length);
  const flats = FLATS.filter((f) => d.parts & f).length;
  const glass = !!(
    d.parts &
    (PART.screen | PART.screenBad | PART.screenGone | PART.rearGone | PART.goneFL | PART.goneFR)
  );
  return { body, flats, glass, engine: !!(d.parts & PART.engineDead), fire: d.fire };
}

export function CarApp() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const cars = useHud((h) => h.myCars);
  const [pick, setPick] = useState(0);
  // (asked now, and again while it's open: where it is moves as it's driven)
  useEffect(() => {
    const ask = () => w?.room?.send("car:mine", {});
    ask();
    const id = setInterval(ask, 3000);
    return () => clearInterval(id);
  }, [w]);
  if (!ph || !w) return null;
  const me = w.me ?? { x: 0, y: 0 };
  const car: MyCar | undefined = cars?.[Math.min(pick, (cars?.length ?? 1) - 1)];
  const send = (type: string, m: Record<string, unknown>) => w.room?.send(type, m);
  return (
    <>
      <Wallpaper id={ph.settingsNow().wallpaper} dim />
      <div className={s.content}>
        <Head title={t("app_car")} ph={ph} />
        <div className={s.scroll} data-car-app={car?.id ?? (cars ? "none" : "asking")}>
          {cars && cars.length === 0 && (
            <div className={s.sub} style={{ padding: 12, whiteSpace: "normal" }} data-car-none>
              {t("carAppNone")}
            </div>
          )}
          {cars && cars.length > 1 && (
            <div className={s.chips}>
              {cars.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  className={cx(i === pick && s.on)}
                  data-nav
                  data-car-pick={c.id}
                  onClick={() => setPick(i)}
                >
                  {c.plate || "—"}
                </button>
              ))}
            </div>
          )}
          {car && <CarCard car={car} me={me} t={t} send={send} ph={ph} />}
        </div>
      </div>
    </>
  );
}

function CarCard({
  car,
  me,
  t,
  send,
  ph,
}: {
  car: MyCar;
  me: { x: number; y: number };
  t: (k: Key) => string;
  send: (type: string, m: Record<string, unknown>) => void;
  ph: NonNullable<ReturnType<typeof useWorld>>["phone"] & object;
}) {
  const d = Math.hypot(car.x - me.x, car.y - me.y);
  const far = d > 8;
  const wr = wrongs(car.dmg);
  const model = t(`carm_${car.model}` as Key);
  const fuel = Math.round(car.fuel * 100);
  const state: string[] = [];
  if (wr.fire >= 3) state.push(t("carStBurnt"));
  else if (wr.fire >= 1) state.push(t("carStFire"));
  if (wr.engine) state.push(t("carStEngine"));
  if (wr.flats) state.push(t("carStFlats").replace("{n}", String(wr.flats)));
  if (wr.glass) state.push(t("carStGlass"));
  if (wr.body > 0.05) state.push(t("carStBody").replace("{n}", String(Math.round(wr.body * 100))));
  const where = car.driven
    ? t("carDriven")
    : `${distLabel(t as never, d)} ${t(`gpsDir_${dirTo(car.x - me.x, car.y - me.y)}` as Key)}`;
  const btn = (label: string, on: () => void, data: string, primary = false) => (
    <button type="button" className={primary ? s.get : cx(s.get, s.later)} data-nav data-car-btn={data} onClick={on}>
      {label}
    </button>
  );
  return (
    <>
      <div className={cx(s.glass, s.carHero)} data-car-card={car.id}>
        <span className={s.carPlate} data-car-plate>
          {car.plate || "—"}
        </span>
        <div className={s.nm}>{model.startsWith("carm_") ? car.model : model}</div>
        <div className={s.sub} data-car-where>
          {where}
          {car.home ? ` · ${t("carHome")}` : ""}
        </div>
        {car.alarm && (
          <div className={s.carAlarm} data-car-alarm>
            <Ic n="bell" size={14} /> {t("carAlarmOn")}
          </div>
        )}
        <div className={s.atmBtns} style={{ justifyContent: "center", flexWrap: "wrap", marginTop: 10 }}>
          {/* (beside it, or it's on the move: no route) */}
          {!car.driven &&
            d >= 6 &&
            btn(
              t("carRoute"),
              () => {
                ph.gps.go({ key: `car:${car.id}`, name: car.plate || model, p: [car.x, car.y] });
                ph.open("maps");
              },
              "route",
              true,
            )}
          {/* (parked: on the move its lights are its driver's) */}
          {!car.driven && btn(t("carFlash"), () => send("car:flash", { id: car.id }), "flash")}
          {car.alarm && btn(t("carHush"), () => send("car:hush", { id: car.id }), "hush")}
        </div>
      </div>
      <div className={s.sec}>{t("carState")}</div>
      <div className={cx(s.glass, s.list)} data-car-state>
        <div className={s.row} style={{ cursor: "default" }}>
          <div className={s.col}>
            <div className={s.nm} data-car-locked={car.locked ? "1" : "0"}>
              {car.locked ? t("carLocked") : t("carUnlocked")}
            </div>
            {far && !car.driven && <div className={s.sub}>{t("carFobFar")}</div>}
          </div>
          {!far &&
            !car.driven &&
            btn(
              car.locked ? t("carUnlock") : t("carLock"),
              () => send("car:lock", { id: car.id, on: !car.locked }),
              "lock",
            )}
        </div>
        <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }}>
          <span className={s.nm} style={{ flex: 1 }}>
            {t("carFuel")}
          </span>
          <span className={s.sub} data-car-fuel={fuel}>
            {fuel}%
          </span>
          <div className={s.rankBar} style={{ width: "100%" }}>
            <i style={{ width: `${fuel}%`, background: fuel < 15 ? "#e0705e" : undefined }} />
          </div>
        </div>
        <div className={s.row} style={{ cursor: "default" }}>
          <span className={s.sub} style={{ whiteSpace: "normal" }} data-car-wrongs={state.length}>
            {state.length ? state.join(" · ") : t("carStFine")}
          </span>
        </div>
      </div>
    </>
  );
}
