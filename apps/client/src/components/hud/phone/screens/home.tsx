"use client";

import { useEffect, useMemo, useState } from "react";
import { type Key, useTr } from "@/lib/i18n";
import type { AppId } from "@/world/phone/store";
import { usePhone } from "@/world/phone/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx, growFrom, Ic, type IconName, NpcFace, PFace, vortexUrl, Wallpaper, when } from "../ui";

// The boot (once a session, over the screen) and the home screen: Reminders, the round grid, the badges.

export function Boot() {
  const t = useTr();
  return (
    <div className={s.boot} data-phone-boot>
      <div className={s.orb} />
      <div className={cx(s.wm, s.holoText)}>VORTEX</div>
      <div className={s.ed}>{t("phEdition")}</div>
      <div className={s.bootBar}>
        <i />
      </div>
      <div className={s.by}>M. VEX SYSTEMS · 1989 / 20XX</div>
    </div>
  );
}

export type HomeApp = { id: AppId; icon: IconName | "vortex" };
const APPS: HomeApp[] = [
  { id: "phone", icon: "phone" },
  { id: "messages", icon: "messages" },
  { id: "camera", icon: "camera" },
  { id: "gallery", icon: "gallery" },
  { id: "vortex", icon: "vortex" },
  { id: "store", icon: "store" },
  { id: "maps", icon: "maps" },
  { id: "bank", icon: "bank" },
  { id: "jobs", icon: "briefcase" },
  { id: "settings", icon: "settings" },
];

/** (plan 173) Home's apps in my order (Settings → Home screen): the ones I placed, then the rest as they come. */
export function homeApps(order: readonly string[]): HomeApp[] {
  const at = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length + APPS.findIndex((a) => a.id === id) : i;
  };
  return [...APPS].sort((a, b) => at(a.id) - at(b.id));
}

// (plan 173, look A) Home: the Reminders card — what you missed, newest first, Enter goes to it — over a grid of
// round icons, four across, no labels: the pointed one's name under them (GTA VI's), twelve a page.
const PER_PAGE = 12;
const COLS = 4;
export function Home() {
  const t = useTr();
  const w = useWorld();
  const wp = usePhone((p) => p.settings.wallpaper);
  const unread = usePhone((p) => p.threads.reduce((n, x) => n + (x.muted || x.kind === "vortex" ? 0 : x.unread), 0));
  const vortexUnread = usePhone((p) => p.threads.find((x) => x.kind === "vortex")?.unread ?? 0);
  const missed = usePhone(
    (p) => p.threads.filter((x) => x.unread > 0 && x.last?.kind === "call" && x.last.from !== p.me.uid).length,
  );
  const sel = usePhone((p) => p.sel);
  const [page, setPage] = useState(0);
  const [pointed, setPointed] = useState<AppId | null>(null);
  const ph = w?.phone;
  const order = usePhone((p) => p.settings.order);
  const apps = useMemo(() => homeApps(order), [order]);
  const pages = Math.max(1, Math.ceil(apps.length / PER_PAGE));
  const shown = apps.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
  // (the pointed app: the one the focus is on — useNav marks it, a frame on)
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again whenever the focus or the page moves
  useEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-screen] [data-nav-on]");
    setPointed((el?.dataset.app as AppId | undefined) ?? null);
  }, [sel, page]);
  // (← on a page's first column, → on its last: the page before, the next)
  useEffect(() => {
    if (!ph || pages < 2) return;
    return ph.navFirst((n) => {
      if (n !== "left" && n !== "right") return false;
      const el = document.querySelector<HTMLElement>("[data-screen] [data-nav-on]");
      const i = Number(el?.dataset.appI ?? -1);
      if (i < 0) return false;
      const col = i % COLS;
      if (n === "right" && (col === COLS - 1 || i === shown.length - 1) && page < pages - 1) setPage(page + 1);
      else if (n === "left" && col === 0 && page > 0) setPage(page - 1);
      else return false;
      return true;
    });
  }, [ph, page, pages, shown.length]);
  if (!ph) return null;
  const badge: Partial<Record<AppId, number>> = { messages: unread, phone: missed, vortex: vortexUnread };
  return (
    <>
      <Wallpaper id={wp} />
      <div className={s.content}>
        <Reminders />
        <div className={s.grid4}>
          {shown.map((a, i) => (
            <button
              key={a.id}
              type="button"
              className={cx(s.app4, s[`t_${a.id}`])}
              data-app={a.id}
              data-app-i={i}
              data-nav-start={i === 0 ? "" : undefined}
              aria-label={t(`app_${a.id}` as Key)}
              onClick={(e) => {
                growFrom(e.currentTarget);
                if (a.id === "camera") ph.camera.open();
                else ph.open(a.id);
              }}
            >
              {a.icon === "vortex" ? (
                // biome-ignore lint/performance/noImgElement: inline SVG data URL
                <img alt="" src={vortexUrl("smug")} draggable={false} />
              ) : (
                <Ic n={a.icon} size={24} />
              )}
              {(badge[a.id] ?? 0) > 0 && <em className={s.badge4}>{badge[a.id]}</em>}
            </button>
          ))}
        </div>
        <div className={s.appName} data-app-name>
          {pointed ? t(`app_${pointed}` as Key) : " "}
        </div>
        <div className={s.dots}>
          {Array.from({ length: pages }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the pages are their numbers
            <i key={i} className={cx(i === page && s.on)} />
          ))}
        </div>
      </div>
    </>
  );
}

// What you missed (plan 173, Notices): unread threads and missed calls, and the notices not yet seen (a job's order,
// the car's alarm, a new app) — newest first, three shown, the rest counted. Enter goes to it.
function Reminders() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const me = usePhone((p) => p.me.uid);
  const threads = usePhone((p) => p.threads);
  const notices = usePhone((p) => p.settings.notices);
  const unread = threads.filter((x) => x.unread > 0 && !x.muted && x.last && x.last.from !== me);
  const unseen = notices.filter((n) => !n.seen);
  const total = unread.reduce((n, x) => n + x.unread, 0) + unseen.length;
  const items = [
    ...unread.map((x) => ({ at: x.last?.at ?? 0, th: x, n: null })),
    ...unseen.map((n) => ({ at: n.at, th: null, n })),
  ].sort((a, b) => b.at - a.at);
  if (!ph) return null;
  return (
    <section className={cx(s.rem, s.glass)} data-reminders>
      <h3>
        {t("phReminders")}
        {total > 0 && <small className={s.remN}>{t("phRemNew").replace("{n}", String(total))}</small>}
      </h3>
      {items.length === 0 && <p className={s.remNone}>{t("phRemNone")}</p>}
      {items.slice(0, 3).map(({ th: x, n }) => {
        if (n)
          return (
            <button
              key={`n${n.at}`}
              type="button"
              className={s.ri}
              data-soft={t("phSoftOpen")}
              data-notice={n.k}
              onClick={() => {
                ph.seeNotice(n.at);
                if (n.app && isApp(n.app)) ph.open(n.app);
              }}
            >
              <span className={s.riMark} data-k={n.k}>
                <Ic
                  n={n.k === "car" ? "bell" : n.k === "job" ? "briefcase" : n.k === "app" ? "store" : "info"}
                  size={15}
                />
              </span>
              <span className={s.riT}>
                <b>{n.t}</b>
                <span className={cx(n.k === "car" && s.riBad)}>{n.b}</span>
              </span>
              <time>{when(n.at)}</time>
            </button>
          );
        if (!x?.last) return null;
        const m = x.last;
        const name = ph.threadName(x);
        const line =
          m.kind === "call"
            ? t(m.call?.video ? "phMissedVideo" : "phMissed")
            : m.kind === "photo"
              ? t("phPhoto")
              : m.body;
        return (
          <button
            key={x.id}
            type="button"
            className={s.ri}
            data-soft={t("phSoftOpen")}
            onClick={() => ph.openThread(x.id)}
          >
            {x.kind === "npc" ? (
              <NpcFace who={x.npc} size={28} />
            ) : (
              <PFace avatar={ph.avatarOf(x.kind === "direct" ? (x.members[0] ?? 0) : m.from)} name={name} size={28} />
            )}
            <span className={s.riT}>
              <b>{name}</b>
              <span className={cx(m.kind === "call" && s.riBad)}>{line}</span>
            </span>
            <time>{when(m.at)}</time>
          </button>
        );
      })}
    </section>
  );
}
const isApp = (a: string): a is AppId => APPS.some((x) => x.id === a);
