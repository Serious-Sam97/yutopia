"use client";

import { CASE_IDS, CASES, RINGTONES, type Ringtone, TEXT_TONES, WALLPAPERS } from "@yutopia/shared/phone";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Key, useTr } from "@/lib/i18n";
import { previewRing, textTone, ui } from "@/world/phone/sounds";
import { type AppId, phone, top, usePhone } from "@/world/phone/store";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import { APPS, type AppDef, homeApps, onPhone } from "../apps";
import s from "../phone.module.css";
import { cx, Head, Ic, type IconName, navItems, PFace, Toggle, vortexUrl, Wallpaper } from "../ui";

// Settings (wallpaper, sounds, the case, theme, text size, vibrate, sleep
// mode = Do-not-disturb, about), the Vortex Store (a shell for now: the
// built-ins, and what's coming) and Maps (GPS later).

export function Settings() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const st = usePhone((p) => p.settings);
  const me = usePhone((p) => p.me);
  const dnd = useHud((h) => h.me?.status === "dnd");
  if (!ph) return null;
  const row = (icon: IconName, bg: string, label: string, right: React.ReactNode, onClick: () => void) => (
    <button type="button" className={s.srow} data-nav onClick={onClick}>
      <span className={s.si} style={{ background: bg }}>
        <Ic n={icon} />
      </span>
      {label}
      {right}
    </button>
  );
  // (plan 173) a choice of three in its row: each a stop of the arrows
  const choice = <V extends string>(
    icon: IconName,
    label: string,
    cur: V,
    opts: readonly (readonly [V, string])[],
    pick: (v: V) => void,
    id: string,
  ) => (
    <div className={cx(s.srow, s.choiceRow)} data-choice={id}>
      <span className={s.si} style={{ background: "#2c2840" }}>
        <Ic n={icon} />
      </span>
      {label}
      <span className={s.mini}>
        {opts.map(([v, name]) => (
          <button
            key={v}
            type="button"
            className={cx(cur === v && s.on)}
            data-nav
            data-pick={v}
            onClick={() => pick(v)}
          >
            {name}
          </button>
        ))}
      </span>
    </div>
  );
  const sizes = [
    ["small", t("phSmall")],
    ["normal", t("phNormal")],
    ["large", t("phLarge")],
  ] as const;
  const vol = st.volume;
  const setVol = (v: number) => {
    const n = Math.max(0, Math.min(100, v));
    if (n === vol) return;
    ph.setSettings({ volume: n });
    // (heard at the new level: the phone's own bus reads it)
    ui("tick", 1);
  };
  const chev = (v: string) => (
    <span className={s.sv}>
      {v}
      <Ic n="chev" size={14} />
    </span>
  );
  return (
    <>
      <Wallpaper id={st.wallpaper} dim />
      <div className={s.content}>
        <Head title={t("app_settings")} ph={ph} />
        <div className={s.scroll}>
          <div
            className={s.glass}
            style={{ display: "flex", alignItems: "center", gap: 10, padding: 10, marginBottom: 10 }}
          >
            <PFace avatar={me.avatar} name={me.name} size={42} />
            <div>
              <div className={s.nm}>{me.name}</div>
              <div className={s.sub}>
                {t(`case_${st.case}` as Key)} ·{" "}
                {t(`wp_${st.wallpaper.startsWith("photo:") ? "portal" : st.wallpaper}` as Key)} ·{" "}
                {t(`tone_${st.ringtone}` as Key)}
              </div>
            </div>
          </div>
          <div className={cx(s.glass, s.idCard)} data-my-id={me.uid}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className={s.sec} style={{ margin: 0 }}>
                {t("phYourId")}
              </div>
              <div className={cx(s.idNum, s.holoText)}>{me.uid}</div>
              <div className={s.sub} style={{ whiteSpace: "normal", fontSize: "calc(11px * var(--ts, 1))" }}>
                {t("phYourIdHint")}
              </div>
            </div>
            <button
              type="button"
              className={s.get}
              data-nav
              onClick={() => {
                void navigator.clipboard?.writeText(String(me.uid)).catch(() => {});
                ph.note(t("phCopied"), 1400);
              }}
            >
              {t("phCopy")}
            </button>
          </div>
          <div className={cx(s.list, s.glass)}>
            {row("wall", "linear-gradient(150deg,#ff7ac8,#a23cf0)", t("phWallpaper"), chev(""), () =>
              ph.go({ app: "settings", view: "wallpaper" }),
            )}
            {row(
              "music",
              "linear-gradient(150deg,#41f3d9,#00766e)",
              t("phSounds"),
              chev(t(`tone_${st.ringtone}` as Key)),
              () => ph.go({ app: "settings", view: "sounds" }),
            )}
            {row(
              "palette",
              `linear-gradient(150deg,${CASES[st.case][1]},${CASES[st.case][2]})`,
              t("phCase"),
              <span className={s.sv}>
                <span className={s.sw} style={{ background: CASES[st.case][0] }} />
                <Ic n="chev" size={14} />
              </span>,
              () => ph.go({ app: "settings", view: "case" }),
            )}
            {/* (plan 173) the volume of the phone's own sounds: − and + in tens, the bar clickable */}
            <div className={s.srow} data-volume={vol}>
              <span className={s.si} style={{ background: "linear-gradient(150deg,#41f3d9,#00766e)" }}>
                <Ic n="music" />
              </span>
              {t("phVolume")}
              <span className={s.volCtl}>
                <button type="button" data-nav data-vol="-" aria-label="−" onClick={() => setVol(vol - 10)}>
                  −
                </button>
                {/* biome-ignore lint/a11y/noStaticElementInteractions: the − and + are the keys' way; this is the mouse's */}
                {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
                <span
                  className={s.volBar}
                  data-nav-skip
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setVol(Math.round(((e.clientX - r.left) / r.width) * 10) * 10);
                  }}
                >
                  <i style={{ width: `${vol}%` }} />
                </span>
                <button type="button" data-nav data-vol="+" aria-label="+" onClick={() => setVol(vol + 10)}>
                  +
                </button>
              </span>
            </div>
            {row("vibrate", "#2c2840", t("phVibrate"), <Toggle on={st.vibrate} />, () =>
              ph.setSettings({ vibrate: !st.vibrate }),
            )}
            {row("moon", "linear-gradient(150deg,#5a4bd8,#241a6a)", t("phSleep"), <Toggle on={dnd} />, () =>
              w?.setStatus(dnd ? "online" : "dnd"),
            )}
          </div>
          <div className={cx(s.list, s.glass)} style={{ marginTop: 10 }}>
            {choice("phone", t("phSize"), st.size, sizes, (v) => ph.setSettings({ size: v }), "size")}
            {choice("text", t("phTextSize"), st.textSize, sizes, (v) => ph.setSettings({ textSize: v }), "text")}
            {choice(
              "text",
              t("phTheme"),
              st.theme,
              [
                ["dark", t("phDark")],
                ["light", t("phLight")],
              ] as const,
              (v) => ph.setSettings({ theme: v }),
              "theme",
            )}
            {row("grid", "linear-gradient(150deg,#ff7ac8,#5a4bd8)", t("phHomeOrder"), chev(""), () =>
              ph.go({ app: "settings", view: "order" }),
            )}
            {/* the GPS: my contacts see me on their map (off unless I turn it on) */}
            {row(
              "maps",
              "linear-gradient(150deg,#41f3d9,#1a6aa8)",
              t("gpsShare"),
              <Toggle on={st.shareLocation} />,
              () => ph.setSettings({ shareLocation: !st.shareLocation }),
            )}
            {row("info", "#2c2840", t("phAbout"), chev(""), () => ph.go({ app: "settings", view: "about" }))}
          </div>
          <p
            className={s.sub}
            style={{ whiteSpace: "normal", fontSize: "calc(11px * var(--ts, 1))", margin: "8px 6px", lineHeight: 1.4 }}
          >
            {t("phSleepHint")}
          </p>
          <p
            className={s.sub}
            style={{
              whiteSpace: "normal",
              fontSize: "calc(11px * var(--ts, 1))",
              margin: "0 6px 8px",
              lineHeight: 1.4,
            }}
          >
            {t("gpsShareHint")}
          </p>
        </div>
      </div>
    </>
  );
}

export function Wallpapers() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const st = usePhone((p) => p.settings);
  const photos = usePhone((p) => p.photos.filter((x) => x.id > 0 && x.kind !== "video").slice(0, 8));
  const [lock, setLock] = useState(false);
  useEffect(() => {
    void ph?.loadPhotos();
  }, [ph]);
  if (!ph) return null;
  const cur = lock ? st.lockWallpaper : st.wallpaper;
  const pick = (id: string) => ph.setSettings(lock ? { lockWallpaper: id } : { wallpaper: id });
  return (
    <>
      <Wallpaper id={cur} dim />
      <div className={s.content}>
        <Head title={t("phWallpaper")} ph={ph} />
        <div className={s.seg}>
          <button type="button" className={cx(!lock && s.on)} onClick={() => setLock(false)} data-nav>
            {t("phHome")}
          </button>
          <button type="button" className={cx(lock && s.on)} onClick={() => setLock(true)} data-nav>
            {t("phLock")}
          </button>
        </div>
        <div className={s.scroll}>
          <div className={s.wps} data-cols="3">
            {WALLPAPERS.map((id) => (
              <button
                key={id}
                type="button"
                className={cx(s.wpt, cur === id && s.wptOn)}
                onClick={() => pick(id)}
                data-nav
                data-wp={id}
              >
                <Wallpaper id={id} />
                <em>{t(`wp_${id}` as Key)}</em>
              </button>
            ))}
          </div>
          {photos.length > 0 && (
            <>
              <div className={s.sec}>{t("phYourPhotos")}</div>
              <div className={s.wps}>
                {photos.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={cx(s.wpt, cur === `photo:${p.id}` && s.wptOn)}
                    style={{
                      height: 80,
                      backgroundImage: `url(${p.url})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                    onClick={() => pick(`photo:${p.id}`)}
                    data-nav
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export function Sounds() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const st = usePhone((p) => p.settings);
  const arg = usePhone((p) => top(p).arg ?? "");
  const forUid = arg.startsWith("tone:") ? Number(arg.slice(5)) : null;
  const [tab, setTab] = useState<"ring" | "text">("ring");
  const [playing, setPlaying] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  // (plan 173) a tone is heard when the focus rests on it — Enter picks it (the first focus, on opening, is quiet)
  const sel = usePhone((p) => p.sel);
  const opened = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: again as the focus moves (or the tab)
  useEffect(() => {
    if (opened.current) {
      opened.current = false;
      return;
    }
    const el = document.querySelector<HTMLElement>("[data-screen] [data-nav-on]");
    const ring = el?.dataset.tone as Ringtone | undefined;
    const text = el?.dataset.ttone as (typeof TEXT_TONES)[number] | undefined;
    if (!ring && !text) return;
    const id = setTimeout(() => {
      if (ring) play(ring);
      else if (text) {
        stop.current?.();
        textTone(text);
      }
    }, 280);
    return () => clearTimeout(id);
  }, [sel, tab]);
  if (!ph) return null;
  const cur = forUid !== null ? (st.tones[String(forUid)] ?? null) : st.ringtone;
  const play = (id: Ringtone) => {
    stop.current?.();
    setPlaying(id);
    stop.current = previewRing(id);
    setTimeout(() => setPlaying((p) => (p === id ? null : p)), 3200);
  };
  return (
    <>
      <Wallpaper id={st.wallpaper} dim />
      <div className={s.content}>
        <Head title={forUid !== null ? ph.nameOf(forUid) : t("phSounds")} ph={ph} />
        {forUid === null && (
          <div className={s.seg}>
            <button type="button" className={cx(tab === "ring" && s.on)} onClick={() => setTab("ring")} data-nav>
              {t("phRingtone")}
            </button>
            <button type="button" className={cx(tab === "text" && s.on)} onClick={() => setTab("text")} data-nav>
              {t("phTextTone")}
            </button>
          </div>
        )}
        <div className={s.scroll}>
          <div className={cx(s.list, s.glass)}>
            {forUid !== null && (
              <button
                type="button"
                className={s.srow}
                data-nav
                onClick={() => {
                  const tones = { ...st.tones };
                  delete tones[String(forUid)];
                  ph.setSettings({ tones });
                }}
              >
                <span className={s.pb}>
                  <Ic n="music" size={12} />
                </span>
                {t("phDefaultTone").replace("{tone}", t(`tone_${st.ringtone}` as Key))}
                {cur === null && (
                  <span className={s.check}>
                    <Ic n="check" size={16} w={2.4} />
                  </span>
                )}
              </button>
            )}
            {(tab === "ring" || forUid !== null) &&
              RINGTONES.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={s.srow}
                  data-nav
                  data-tone={id}
                  onClick={() => {
                    play(id);
                    if (forUid !== null) ph.setSettings({ tones: { ...st.tones, [String(forUid)]: id } });
                    else ph.setSettings({ ringtone: id });
                  }}
                >
                  <span className={cx(s.pb, playing === id && s.pbOn)}>
                    <Ic n="play" size={11} fill />
                  </span>
                  {t(`tone_${id}` as Key)}
                  {cur === id && (
                    <span className={s.check}>
                      <Ic n="check" size={16} w={2.4} />
                    </span>
                  )}
                </button>
              ))}
            {tab === "text" &&
              forUid === null &&
              TEXT_TONES.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={s.srow}
                  data-nav
                  data-ttone={id}
                  onClick={() => {
                    textTone(id);
                    ph.setSettings({ textTone: id });
                  }}
                >
                  <span className={s.pb}>
                    <Ic n="play" size={11} fill />
                  </span>
                  {t(`ttone_${id}` as Key)}
                  {st.textTone === id && (
                    <span className={s.check}>
                      <Ic n="check" size={16} w={2.4} />
                    </span>
                  )}
                </button>
              ))}
          </div>
        </div>
      </div>
    </>
  );
}

// (plan 173) Home's order: Enter picks an app up, the arrows carry it, Enter (or Back) puts it down
export function HomeOrder() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const order = usePhone((p) => p.settings.order);
  const installed = usePhone((p) => p.settings.installed);
  const jobs = useHud((h) => h.jobs);
  const wp = usePhone((p) => p.settings.wallpaper);
  const apps = useMemo(() => homeApps({ order, installed, jobs }), [order, installed, jobs]);
  const [held, setHeld] = useState<string | null>(null);
  const live = useRef({ held });
  live.current = { held };
  useEffect(() => {
    if (!ph || !held) return;
    const offs = [
      ph.navFirst((n) => {
        if (n === "left" || n === "right") return true;
        if (n !== "up" && n !== "down") return false;
        const h = live.current.held;
        const ids = homeApps({ ...phone.get().settings, jobs: hud.get().jobs }).map((a) => a.id as string);
        const i = ids.indexOf(h ?? "");
        const j = i + (n === "up" ? -1 : 1);
        if (i < 0 || j < 0 || j >= ids.length) return true;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        ph.setSettings({ order: ids });
        ui("tick", 0.4);
        return true;
      }),
      ph.interceptBack(() => {
        setHeld(null);
        return true;
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [ph, held]);
  // the focus rides with the app carried
  // biome-ignore lint/correctness/useExhaustiveDependencies: again when the order moved it
  useLayoutEffect(() => {
    if (!held) return;
    const root = document.querySelector<HTMLElement>("[data-screen]");
    const at = root ? navItems(root).findIndex((x) => x.dataset.order === held) : -1;
    if (at >= 0 && phone.get().sel !== at) phone.set({ sel: at });
  }, [apps, held]);
  if (!ph) return null;
  return (
    <>
      <Wallpaper id={wp} dim />
      <div className={s.content}>
        <Head title={t("phHomeOrder")} ph={ph} />
        <div className={s.scroll} data-home-order>
          <div className={cx(s.list, s.glass)}>
            {apps.map((a, i) => (
              <button
                key={a.id}
                type="button"
                className={cx(s.orderRow, held === a.id && s.held)}
                data-nav
                data-order={a.id}
                data-soft={held === a.id ? t("phPutDown") : t("phPickUp")}
                onClick={() => {
                  setHeld(held === a.id ? null : a.id);
                  ui("tap", 0.4);
                }}
              >
                <span className={cx(s.app4, s[`t_${a.id}`])} style={a.tint ? { background: a.tint } : undefined}>
                  {a.icon === "vortex" ? (
                    // biome-ignore lint/performance/noImgElement: inline SVG data URL
                    <img alt="" src={vortexUrl("smug")} draggable={false} />
                  ) : (
                    <Ic n={a.icon} size={15} />
                  )}
                </span>
                {t(a.name)}
                <em>{held === a.id ? "↑ ↓" : i < 12 ? "" : `${Math.floor(i / 12) + 1}`}</em>
              </button>
            ))}
          </div>
          <p className={s.sub} style={{ whiteSpace: "normal", margin: "8px 6px", lineHeight: 1.4 }}>
            {t("phHomeOrderHint")}
          </p>
          {order.length > 0 && (
            <button
              type="button"
              className={s.get}
              style={{ margin: "0 6px" }}
              data-nav
              data-order-reset
              onClick={() => {
                setHeld(null);
                ph.setSettings({ order: [] });
              }}
            >
              {t("phOrderReset")}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

export function CasePick() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const st = usePhone((p) => p.settings);
  if (!ph) return null;
  return (
    <>
      <Wallpaper id={st.wallpaper} dim />
      <div className={s.content}>
        <Head title={t("phCase")} ph={ph} />
        <p className={s.sub} style={{ whiteSpace: "normal", margin: "0 4px 14px" }}>
          {t("phCaseSeen")}
        </p>
        <div className={s.cases} data-cols="4">
          {CASE_IDS.map((id) => {
            const [b, hi, lo] = CASES[id];
            return (
              <button
                key={id}
                type="button"
                className={s.caseBtn}
                data-nav
                data-case={id}
                onClick={() => ph.setSettings({ case: id })}
              >
                <span
                  className={cx(s.caseBack, st.case === id && s.caseOn)}
                  style={{
                    background:
                      id === "vortex"
                        ? "linear-gradient(160deg,rgba(255,45,149,.6),rgba(80,20,140,.8) 50%,rgba(0,229,208,.55))"
                        : `linear-gradient(145deg,${hi},${b} 40%,${lo})`,
                  }}
                />
                {t(`case_${id}` as Key)}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

export function About() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  if (!ph) return null;
  return (
    <>
      <Wallpaper id="orb" />
      <div className={cx(s.content, s.night)}>
        <Head title={t("phAbout")} ph={ph} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 20 }}>
          <div className={s.orb} style={{ width: 90, height: 90 }} />
          <div className={cx(s.wm, s.holoText)} style={{ fontSize: "calc(24px * var(--ts, 1))", marginTop: 34 }}>
            VORTEX
          </div>
          <p className={s.empty} style={{ padding: "16px 12px" }}>
            {t("phAboutText")}
          </p>
        </div>
      </div>
    </>
  );
}

// ── the Vortex Store (a shell: the storefront and what's coming) ───────────
// (plan 173 phase 7) The Store: the optional apps — get one (it's on Home, a notice says so), open it, remove it
// (asked first); the ones not made yet are listed, SOON. Kept in the account (settings.installed).
export function Store() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const st = usePhone((p) => p.settings);
  const [cat, setCat] = useState("all");
  const [sure, setSure] = useState<string | null>(null);
  useEffect(() => {
    if (!sure) return;
    const id = setTimeout(() => setSure(null), 4000);
    return () => clearTimeout(id);
  }, [sure]);
  if (!ph) return null;
  const optional = APPS.filter((a) => a.kind === "optional" && (cat === "all" || a.cat === cat));
  const mine = optional.filter((a) => onPhone(a, st));
  const more = optional.filter((a) => !onPhone(a, st));
  const install = (a: AppDef) => {
    ph.setSettings({ installed: [...new Set([...st.installed, a.id])] });
    ui("connect", 0.5);
    ph.notify({ kind: "app", title: t(a.name), body: t("phAddedApp"), app: a.id, mark: "store", tint: a.tint });
  };
  const remove = (a: AppDef) => {
    if (sure !== a.id) return setSure(a.id);
    setSure(null);
    ph.setSettings({
      installed: st.installed.filter((x) => x !== a.id),
      order: st.order.filter((x) => x !== a.id),
    });
    ui("back", 0.5);
  };
  const tile = (a: AppDef) => (
    <span className={cx(s.tile, s[`t_${a.id}`])} style={a.tint ? { background: a.tint } : undefined}>
      <Ic n={a.icon === "vortex" ? "store" : a.icon} />
    </span>
  );
  const row = (a: AppDef, right: React.ReactNode) => (
    <div key={a.id} className={s.sapp} data-store-app={a.id}>
      {tile(a)}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className={s.nm}>{t(a.name)}</div>
        <div className={s.sub} style={{ whiteSpace: "normal" }}>
          {a.desc ? t(a.desc) : ""}
        </div>
      </div>
      {right}
    </div>
  );
  return (
    <>
      <Wallpaper id={st.wallpaper} dim />
      <div className={s.content}>
        <Head title={t("app_store")} ph={ph} />
        <div className={s.scroll}>
          <div className={s.feat}>
            <div className={s.orb} />
            <b>{t("phStoreFeature")}</b>
            <span>{t("phStoreBy")}</span>
          </div>
          <div className={s.chips}>
            {(["all", "tools", "games", "music", "weird"] as const).map((c) => (
              <button key={c} type="button" className={cx(cat === c && s.on)} onClick={() => setCat(c)} data-nav>
                {t(`cat_${c}` as Key)}
              </button>
            ))}
          </div>
          {mine.length > 0 && (
            <>
              <div className={s.sec}>{t("phOnPhone")}</div>
              <div className={s.glass} style={{ borderRadius: 16 }}>
                {mine.map((a) =>
                  row(
                    a,
                    <span style={{ display: "flex", gap: 6, flex: "none" }}>
                      <button
                        type="button"
                        className={s.get}
                        data-nav
                        data-store-open={a.id}
                        onClick={() => ph.open(a.id as AppId)}
                      >
                        {t("phOpen")}
                      </button>
                      <button
                        type="button"
                        className={cx(s.get, s.later, sure === a.id && s.srowBad)}
                        data-nav
                        data-store-remove={a.id}
                        onClick={() => remove(a)}
                      >
                        {sure === a.id ? t("phRemoveAppSure") : t("phRemoveApp")}
                      </button>
                    </span>,
                  ),
                )}
              </div>
            </>
          )}
          {more.length > 0 && (
            <>
              <div className={s.sec}>{t("phMoreApps")}</div>
              <div className={s.glass} style={{ borderRadius: 16 }}>
                {more.map((a) =>
                  row(
                    a,
                    a.soon ? (
                      <button type="button" className={cx(s.get, s.later)} disabled data-store-soon={a.id}>
                        {t("phSoon")}
                      </button>
                    ) : (
                      <button type="button" className={s.get} data-nav data-store-get={a.id} onClick={() => install(a)}>
                        {t("phInstall")}
                      </button>
                    ),
                  ),
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
