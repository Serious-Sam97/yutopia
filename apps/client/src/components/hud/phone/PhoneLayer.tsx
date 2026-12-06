"use client";

import { Component, type ReactNode, useEffect, useRef, useState } from "react";
import { useTr } from "@/lib/i18n";
import { useLamp } from "@/lib/lamp";
import { prefs } from "@/lib/prefs";
import { phone, top, usePhone } from "@/world/phone/store";
import { useHud } from "@/world/store";
import { useWorld } from "../ctx";
import { canOpen } from "./apps";
import s from "./phone.module.css";
import { CallScreen } from "./screens/call";
import { CarApp } from "./screens/car";
import { Gps, GpsHud } from "./screens/gps";
import { Boot, Home } from "./screens/home";
import { JobApp } from "./screens/jobs-apps";
import { GroupInfo, Messages, NewThread, Thread } from "./screens/messages";
import { Bank, Jobs } from "./screens/money";
import { AddContact, ContactCard, PhoneApp, VortexCard } from "./screens/people";
import { Gallery, PhotoView, SendTo, Viewfinder } from "./screens/photos";
import { About, CasePick, HomeOrder, Settings, Sounds, Store, Wallpapers } from "./screens/settings";
import { WeatherApp } from "./screens/weather";
import { caseVars, cx, Ic, PFace, SoftKeys, StatusBar, secs, useNav, VxFace } from "./ui";

// Vortex Mobile on screen (docs/plan/21-cellphone.md): the phone slides up
// bottom-right while you keep walking (P, or the dock's phone key), peeks up
// when a text arrives, keeps a pill at the top while a call goes on with it
// put away, and turns the whole screen into the viewfinder for the camera.
export function PhoneLayer() {
  return (
    <PhoneGuard>
      <PhoneLayerInner />
    </PhoneGuard>
  );
}

// A bug in the phone never takes the world down: it puts the phone away and
// comes back clean (the error is logged).
class PhoneGuard extends Component<{ children: ReactNode }, { broke: number }> {
  state = { broke: 0 };
  static getDerivedStateFromError() {
    return { broke: Date.now() };
  }
  componentDidCatch(e: unknown) {
    console.error("[phone] screen crashed", e);
    const ph = (
      window as unknown as { __yutopia?: { phone?: { camera: { close(): void }; setOpen(o: boolean): void } } }
    ).__yutopia?.phone;
    ph?.camera.close();
    ph?.setOpen(false);
    phone.set({ stack: [{ app: "home" }], sel: 0 });
    setTimeout(() => this.setState({ broke: 0 }), 300);
  }
  render() {
    return this.state.broke ? null : this.props.children;
  }
}

function PhoneLayerInner() {
  const open = usePhone((p) => p.open);
  const camera = usePhone((p) => !!p.camera);
  const theme = usePhone((p) => p.settings.theme);
  const textSize = usePhone((p) => p.settings.textSize);
  // (plan 173: on the desktop HUD the notices are cards over the minimap — the phone doesn't peek up)
  const lamp = useLamp();
  return (
    <div
      className={cx(s.layer, theme === "light" && s.light)}
      // (plan 173: every font of the sheet is calc(px × --ts): Text size moves them all)
      style={{ fontSize: 14, ["--ts" as never]: textSize === "small" ? 0.98 : textSize === "large" ? 1.24 : 1.1 }}
      data-phone
    >
      {camera ? <Viewfinder /> : open ? <PhoneDock /> : lamp ? null : <Peek />}
      {/* (plan 173: one waypoint — on the desktop HUD the radar draws its line: no second map in the corner) */}
      {!camera && <GpsHud corner={!lamp} />}
      {!open && <CallPill />}
      <FlashFx />
    </div>
  );
}

// ── the phone, out ──────────────────────────────────────────────────────────
function PhoneDock() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone ?? null;
  const settings = usePhone((p) => p.settings);
  const screen = usePhone(top);
  const depth = usePhone((p) => p.stack.length);
  const note = usePhone((p) => p.note);
  const root = useRef<HTMLDivElement>(null);
  const key = `${screen.app}|${screen.view ?? ""}|${screen.arg ?? ""}|${depth}`;
  useNav(root, ph, key);
  const car = useHud((h) => !!h.phone.car);
  const place = useDockPlace(car, settings.size);
  // (plan 173: motion) deeper: the app grows from its icon; back: it slides in from the left; reduced motion: fades
  // (sticky till the depth changes again: a re-render mustn't swap the animation and replay it)
  const lastDepth = useRef(depth);
  const dirRef = useRef<"fwd" | "back" | "same">("same");
  if (depth !== lastDepth.current) {
    dirRef.current = depth > lastDepth.current ? "fwd" : "back";
    lastDepth.current = depth;
  }
  const dir = dirRef.current;
  const rm = prefs().reducedMotion;
  const mobile = typeof window !== "undefined" && window.matchMedia?.("(max-width: 640px)").matches;
  if (!ph) return null;
  return (
    <section
      className={cx(s.dock, car && s.dockCar)}
      style={place}
      aria-label={t("phMobile")}
      data-phone-open
      data-phone-size={settings.size}
    >
      {/* (plan 173 phase 8) the burner: a black candybar's shell while its app is open */}
      <div
        className={cx(s.phone, settings.case === "vortex" && s.vortexCase, screen.app === "burner" && s.burnerCase)}
        style={caseVars(screen.app === "burner" ? "graphite" : settings.case) as never}
        data-burner-shell={screen.app === "burner" ? "" : undefined}
      >
        <span className={s.vol} />
        <div className={s.screen} ref={root} data-screen={key} data-dir={dir} data-rm={rm ? "" : undefined}>
          <span className={s.punch} />
          {screen.app !== "boot" && <StatusBar />}
          <Route />
          <BootVeil />
          <InBanner />
          {note && <div className={s.note}>{note}</div>}
          {!mobile && screen.app !== "boot" && <SoftKeys home={depth <= 1} />}
          <button
            type="button"
            data-nav-skip
            className={s.homeInd}
            aria-label={t("phPutAway")}
            onClick={() => (screen.app === "home" ? ph.setOpen(false) : ph.home())}
          />
        </div>
      </div>
    </section>
  );
}

// (plan 173: the object on screen) the drawn phone is 300 × 620; on foot it stands 52 % of the view's height (Small
// 44 %, Large 62 %; 460–680 px), in a vehicle 40 % (340–520 px) and lower in the corner, so the road stays in view.
const DOCK_H = 620;
export function dockHeight(viewH: number, car: boolean, size: "small" | "normal" | "large"): number {
  const frac = car ? 0.4 : size === "small" ? 0.44 : size === "large" ? 0.62 : 0.52;
  const [lo, hi] = car ? [340, 520] : [460, 680];
  // (never taller than the window leaves room for: a short window shrinks it below the minimum)
  return Math.min(Math.max(lo, Math.min(hi, viewH * frac)), viewH - 120);
}
function useDockPlace(car: boolean, size: "small" | "normal" | "large") {
  const [vh, setVh] = useState(() => (typeof window === "undefined" ? 900 : window.innerHeight));
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  // (F11c: a narrow screen keeps its bottom sheet — the sheet's own rules)
  if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 640px)").matches) return undefined;
  const h = dockHeight(vh, car, size);
  const bottom = car ? 18 : Math.round(Math.max(24, (vh - h) * 0.3));
  return { scale: String(h / DOCK_H), bottom: `${bottom}px` };
}

// (plan 173) the first open's portal, over the screen for its 1.9 s — the keys already the screen's under it
const BOOT_MS = 1900;
function BootVeil() {
  const at = usePhone((p) => p.bootAt);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!at) return;
    const left = at + BOOT_MS - Date.now();
    if (left <= 0) return;
    const t = setTimeout(() => tick((n) => n + 1), left);
    return () => clearTimeout(t);
  }, [at]);
  if (!at || Date.now() - at >= BOOT_MS) return null;
  return (
    <div className={s.bootVeil} data-nav-skip aria-hidden="true">
      <Boot />
    </div>
  );
}

function Route() {
  const sc = usePhone(top);
  const installed = usePhone((p) => p.settings.installed);
  const jobs = useHud((h) => h.jobs);
  const arg = sc.arg ?? "";
  // (plan 173 phase 7) an app not on the phone (removed, never installed; a job's I've left): Home
  if (!canOpen(sc.app, { installed, jobs })) return <Home />;
  switch (sc.app) {
    case "boot":
      return <Boot />;
    case "call":
      return <CallScreen />;
    case "messages":
      if (sc.view === "thread") return <Thread id={Number(arg)} key={arg} />;
      if (sc.view === "new") return <NewThread group={arg === "group"} />;
      if (sc.view === "group") return <GroupInfo id={Number(arg)} key={arg} />;
      return <Messages />;
    case "contacts":
      if (sc.view === "card") return <ContactCard uid={Number(arg)} key={arg} />;
      if (sc.view === "add") return <AddContact />;
      return <PhoneApp tab="contacts" />;
    case "phone":
      return <PhoneApp tab={arg || "contacts"} />;
    case "gallery":
      if (sc.view === "photo") return <PhotoView id={Number(arg)} key={arg} />;
      if (sc.view === "send") return <SendTo id={Number(arg)} />;
      return <Gallery />;
    case "settings":
      if (sc.view === "wallpaper") return <Wallpapers />;
      if (sc.view === "sounds") return <Sounds />;
      if (sc.view === "case") return <CasePick />;
      if (sc.view === "about") return <About />;
      if (sc.view === "order") return <HomeOrder />;
      return <Settings />;
    case "store":
      return <Store />;
    case "maps":
      return <Gps />;
    case "vortex":
      return <VortexCard />;
    case "bank":
      return <Bank />;
    case "jobs":
      return <Jobs />;
    case "weather":
      return <WeatherApp />;
    case "car":
      return <CarApp />;
    case "dispatch":
    case "mdt":
    case "burner":
    case "works":
    case "cases":
      return <JobApp app={sc.app} more={sc.view === "more"} key={`${sc.app}:${sc.view ?? ""}`} />;
    default:
      return <Home />;
  }
}

// ── (plan 173) a notice while it's out: the banner slides down inside the screen; Enter on a text's goes to it ──
function InBanner() {
  const w = useWorld();
  const b = usePhone((x) => x.banner);
  if (!b || !w?.phone) return null;
  const ph = w.phone;
  return (
    <button
      type="button"
      className={cx(s.banner, s.inBanner)}
      key={b.key}
      data-nav-skip
      data-phone-banner={b.kind}
      onClick={() => {
        phone.set({ banner: null });
        if (b.thread !== undefined) void ph.openThread(b.thread);
      }}
    >
      {b.avatar === "vortex" ? (
        <VxFace size={30} />
      ) : b.avatar ? (
        <PFace avatar={b.avatar} name={b.title} size={30} />
      ) : (
        <Ic n={b.kind === "job" ? "briefcase" : b.kind === "car" ? "bell" : "info"} size={20} />
      )}
      <div style={{ minWidth: 0, textAlign: "left", flex: 1 }}>
        <div className={s.nm}>{b.title}</div>
        <div className={s.sub}>{b.body}</div>
      </div>
    </button>
  );
}

// ── a text while it's away: it peeks up with a banner ─────────────────────
function Peek() {
  const w = useWorld();
  const p = usePhone((x) => x.peek);
  const c = usePhone((x) => x.settings.case);
  const wp = usePhone((x) => x.settings.lockWallpaper);
  if (!p || !w?.phone) return null;
  return (
    <button
      type="button"
      className={s.peek}
      key={p.key}
      onClick={() => w.phone?.setOpen(true)}
      aria-label={`${p.title}: ${p.body}`}
      data-phone-peek
    >
      <div className={s.phone} style={caseVars(c) as never}>
        <div className={s.screen}>
          <span className={s.punch} />
          <WallpaperLite id={wp} />
          <StatusBar />
          <div className={s.banner}>
            {p.avatar === "vortex" ? <VxFace size={34} /> : <PFace avatar={p.avatar} name={p.title} size={34} />}
            <div style={{ minWidth: 0, textAlign: "left" }}>
              <div className={s.nm}>{p.title}</div>
              <div className={s.sub} style={{ color: "#e7e0ff" }}>
                {p.body}
              </div>
            </div>
            <span className={s.bannerAp}>{p.kind === "missed" ? "☎" : "now"}</span>
          </div>
        </div>
      </div>
    </button>
  );
}
function WallpaperLite({ id }: { id: string }) {
  return <div className={cx(s.wp, s[`wp_${id}`] ?? s.wp_portal)} />;
}

// ── a call going on with the phone put away ───────────────────────────────
function CallPill() {
  const t = useTr();
  const w = useWorld();
  const c = usePhone((p) => p.call);
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, []);
  if (!c || c.phase !== "live" || !w?.phone) return null;
  const other = c.peers.find((x) => x.state === "in") ?? c.peers[0];
  const name = c.peers.filter((x) => x.state === "in").length > 1 ? `${other?.name ?? ""} +` : (other?.name ?? "");
  return (
    // (a div: the hang-up button is inside it)
    // biome-ignore lint/a11y/useSemanticElements: it holds a button of its own
    <div
      className={s.pill}
      onClick={() => w.phone?.setOpen(true)}
      onKeyDown={() => {}}
      role="button"
      tabIndex={-1}
      data-call-pill
    >
      {other && <PFace avatar={other.avatar} name={other.name} size={30} status="call" />}
      <span>{t("phOnCallWith").replace("{name}", name.split(" ")[0] ?? "")}</span>
      <span className={s.pillT}>{secs(Math.max(0, Math.floor((Date.now() - c.startedAt) / 1000)))}</span>
      {/* (plan 173: the mouse is the camera — the phone comes up with ↑, hang up there) */}
      <kbd className={s.pillKey}>↑</kbd>
      <button
        type="button"
        className={s.pillEnd}
        aria-label={t("phEnd")}
        onClick={(e) => {
          e.stopPropagation();
          w.phone?.calls.hangup();
        }}
      >
        <Ic n="end" size={16} fill />
      </button>
    </div>
  );
}

// ── the camera's flash (mine, on screen) ──────────────────────────────────
function FlashFx() {
  const [k, setK] = useState(0);
  useEffect(() => {
    const on = () => setK(Date.now());
    document.addEventListener("phone:flash", on);
    return () => document.removeEventListener("phone:flash", on);
  }, []);
  const camera = useHud((h) => h.phone.camera);
  if (!k || !camera) return null;
  return <div key={k} className={s.flash} />;
}

// for the dev pages / e2e
if (typeof window !== "undefined") (window as unknown as { __phone: unknown }).__phone = phone;
