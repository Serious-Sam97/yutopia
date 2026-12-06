"use client";

import {
  detailName,
  fmtMoney,
  hireWhy,
  JOB_IDS,
  JOBS,
  type JobId,
  type MoneyLine,
  RANK_PAY,
  RANK_XP,
  rankOf,
  rankProgress,
  whyName,
} from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { yutopia } from "@/lib/api";
import { lang, useTr } from "@/lib/i18n";
import { atmNear, jobPlaceNear } from "@/world/jobs-near";
import { usePhone } from "@/world/phone/store";
import { hud, useHud } from "@/world/store";
import { type AtmBtn, AtmMoves, useAtm } from "../../AtmMoves";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx, Head, Ic, Wallpaper, when } from "../ui";
import { BuilderBoard } from "./builder";
import { CrimeBurner } from "./crime";
import { DetectiveBoard } from "./detective";
import { PoliceBoard } from "./police";
import { TransportBoard, TransportOrders } from "./transport";

// (plan 144) The Bank — what I have, the ATM's moves when I'm at one, my statement — and the Jobs: mine (rank, duty,
// quit) and the town's (where each hires). The server decides every §; these only ask.

/** "At the {place}" for a place named with its own article (plan 147: "the contact, upstairs in the Bar") */
const atLine = (line: string, place: string) => line.replace("{place}", place).replace(/\bthe the\b/i, "the");

/** (plan 150) The HQ's door out on the land (its face's side, a step out) — the detective's waypoint. */
function hqDoor(
  G: { BUILDINGS: readonly { kind: string; x0: number; x1: number; z0: number; z1: number; face: string }[] } | null,
) {
  const b = G?.BUILDINGS.find((q) => q.kind === "hq");
  if (!b) return null;
  const mx = (b.x0 + b.x1) / 2;
  const mz = (b.z0 + b.z1) / 2;
  const at: Record<string, [number, number]> = {
    n: [mx, b.z0 - 2],
    s: [mx, b.z1 + 2],
    w: [b.x0 - 2, mz],
    e: [b.x1 + 2, mz],
  };
  const [x, y] = at[b.face] ?? [mx, mz];
  return { x, y };
}

/** Where I stand, looked at again each second (the ATM's reach, a job's desk). */
function useHere<T>(f: () => T): T {
  const [v, setV] = useState(f);
  useEffect(() => {
    const id = setInterval(() => setV(f), 1000);
    return () => clearInterval(id);
  }, [f]);
  return v;
}

export function Bank() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const wp = usePhone((p) => p.settings.wallpaper);
  const money = useHud((h) => h.money);
  const [log, setLog] = useState<MoneyLine[] | null>(null);
  const [atmFn] = useState(() => () => (w ? atmNear(w.G, { level: w.level, x: w.me.x, y: w.me.y }) : null));
  const atm = useHere(atmFn);
  const a = useAtm();
  // (Back steps back through the ATM's moves first, as the machine's own Back)
  const inMoves = !!atm && a.step !== "menu" && a.step !== "wait";
  useEffect(() => {
    if (!ph || !inMoves) return;
    return ph.interceptBack(() => {
      if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
      if (a.step === "done") a.again();
      else a.key("X");
      return true;
    });
  }, [ph, inMoves, a]);
  const seq = money?.seq ?? 0;
  const pt = lang() === "pt";
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again after each move
  useEffect(() => {
    let live = true;
    yutopia
      .myMoney()
      .then((r) => live && setLog(r.log))
      .catch(() => live && setLog([]));
    return () => {
      live = false;
    };
  }, [seq]);
  if (!ph || !w) return null;
  const cash = money?.cash ?? 0;
  const bank = money?.bank ?? 0;
  // (plan 173) the ATM's own moves, in the phone's look
  const atmBtn: AtmBtn = (label, on, off = false, id) => (
    <button
      key={id ?? label}
      type="button"
      className={s.get}
      data-nav
      data-atm-btn={id}
      disabled={off}
      style={off ? { opacity: 0.4 } : undefined}
      onClick={on}
    >
      {label}
    </button>
  );
  return (
    <>
      <Wallpaper id={wp} dim />
      <div className={s.content}>
        <Head title={t("app_bank")} ph={ph} />
        <div className={s.scroll} data-phone-bank>
          <div className={cx(s.glass, s.money)}>
            <div className={s.sec} style={{ margin: 0 }}>
              {t("bkCash")}
            </div>
            <div className={s.cashBig} data-bank-cash={cash}>
              {fmtMoney(cash)}
            </div>
            <div className={s.moneyRow}>
              {t("bkBank")} <b data-bank-bank={bank}>{fmtMoney(bank)}</b>
            </div>
            {atm ? (
              <>
                <div className={s.sec} style={{ marginTop: 12 }}>
                  {t("bkAtm")}
                </div>
                <AtmMoves
                  a={a}
                  btn={atmBtn}
                  grid={(c) => (
                    <div className={s.atmBtns} data-atm>
                      {c}
                    </div>
                  )}
                  typedView={
                    <div className={s.atmType}>
                      <input
                        inputMode="numeric"
                        placeholder={a.tt("type")}
                        value={a.typed ? fmtMoney(Number(a.typed)) : ""}
                        data-nav
                        data-atm-typed={a.typed}
                        onChange={(e) => a.setTyped(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 6))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            a.key("E");
                          }
                          e.stopPropagation();
                        }}
                      />
                      <div className={s.atmBtns}>
                        {atmBtn(a.tt(a.step === "type-in" ? "in" : "out"), () => a.key("E"), !a.typed, "enter")}
                        {atmBtn(a.tt("back"), () => a.key("X"), false, "cancel")}
                      </div>
                    </div>
                  }
                />
              </>
            ) : (
              <div className={s.sub} style={{ whiteSpace: "normal", marginTop: 10 }}>
                {t("bkFindAtm")}
              </div>
            )}
          </div>
          <div className={s.sec}>{t("bkStatement")}</div>
          <div className={cx(s.glass, s.list)} data-bank-log>
            {log === null && <div className={s.empty}>{t("phLoading")}</div>}
            {log?.length === 0 && <div className={s.empty}>{t("bkNone")}</div>}
            {log?.map((l) => {
              const n = l.cash + l.bank;
              return (
                <div key={l.id} className={s.row} style={{ cursor: "default" }}>
                  <div className={s.col}>
                    <div className={s.nm}>{whyName(l.why, pt)}</div>
                    <div className={s.sub}>
                      {l.detail ? `${detailName(l.detail, pt)} · ` : ""}
                      {when(l.at)}
                    </div>
                  </div>
                  <div className={n >= 0 ? s.amtIn : s.amtOut} style={{ font: "600 13px var(--font-body)" }}>
                    {l.why === "atm" ? fmtMoney(Math.abs(l.cash)) : `${n >= 0 ? "+" : "−"}${fmtMoney(Math.abs(n))}`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}

export function Jobs() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const wp = usePhone((p) => p.settings.wallpaper);
  const jobs = useHud((h) => h.jobs);
  const [atFn] = useState(() => () => (w ? jobPlaceNear(w.map, { level: w.level, x: w.me.x, y: w.me.y }) : null));
  const at = useHere(atFn);
  const pt = lang() === "pt";
  // (plan 150) each job's pay, today's and in all (the statement's), read again as money moves; quitting asked first
  const seq = useHud((h) => h.money?.seq ?? 0);
  const [paid, setPaid] = useState<Partial<Record<JobId, { today: number; total: number }>>>({});
  const [quitting, setQuitting] = useState<JobId | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again after each move
  useEffect(() => {
    let live = true;
    yutopia
      .myMoney()
      .then((r) => live && setPaid(r.pay ?? {}))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [seq]);
  if (!ph || !w) return null;
  const L = pt ? 1 : 0;
  const held = jobs.filter((j) => j.hired).map((j) => j.job);
  const mine = jobs.filter((j) => j.hired);
  const others = JOB_IDS.filter((id) => !held.includes(id));
  const xpOf = (id: JobId) => jobs.find((j) => j.job === id)?.xp ?? 0;
  const rankLine = (id: JobId) => {
    const r = rankOf(xpOf(id));
    return `${JOBS[id].ranks[r - 1][L]} · ${t("jbRank").replace("{n}", String(r))}`;
  };
  // (plan 150) the XP in numbers, the next rank with what it brings; the pay so far
  const xpLine = (id: JobId) => {
    const xp = xpOf(id);
    const r = rankOf(xp);
    if (r >= RANK_XP.length) return `${xp} XP · ${t("jbTop")}`;
    return t("jbXp").replace("{xp}", String(xp)).replace("{next}", String(RANK_XP[r]));
  };
  const nextLine = (id: JobId) => {
    const r = rankOf(xpOf(id));
    if (r >= RANK_XP.length) return null;
    const perk = JOBS[id].perks[r]?.[L];
    const up = t("jbPayUp").replace("{n}", String(Math.round(RANK_PAY[r] * 100)));
    return `${t("jbNext").replace("{title}", JOBS[id].ranks[r][L])} — ${up}${perk ? ` · ${perk}` : ""}`;
  };
  const paidLine = (id: JobId) => {
    const p = paid[id];
    if (!p?.total) return null;
    return t("jbPaid").replace("{today}", fmtMoney(p.today)).replace("{total}", fmtMoney(p.total));
  };
  const way = (id: JobId) => {
    const pl = JOBS[id].place;
    if (!pl || (typeof pl.level === "number" && pl.level !== 0)) return null;
    // (out on the land, or in a town building — plan 146's station: its spot's on the map; plan 150: the HQ's, its
    // door out on the land)
    const hq = pl.level === "home" ? hqDoor(w.G) : null;
    if (pl.level === "home" && !hq) return null;
    const to = hq ?? { x: pl.x, y: pl.y };
    return (
      <button
        type="button"
        className={cx(s.get, s.later)}
        data-nav
        data-job-way={id}
        onClick={() => hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { ...to, name: pl.name[L] } } }))}
      >
        {t("jbWay")}
      </button>
    );
  };
  return (
    <>
      <Wallpaper id={wp} dim />
      <div className={s.content}>
        <Head title={t("app_jobs")} ph={ph} />
        <div className={s.scroll} data-phone-jobs>
          {mine.length > 0 && (
            <>
              <div className={s.sec}>{t("jbMine")}</div>
              <div className={cx(s.glass, s.list)}>
                {mine.map((j) => {
                  const atPlace = at === j.job;
                  return (
                    <div key={j.job} className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-job={j.job}>
                      <span className={cx(s.si, s.t_jobs)}>
                        <Ic n="briefcase" />
                      </span>
                      <div className={s.col}>
                        <div className={s.nm}>
                          {JOBS[j.job].name[L]}{" "}
                          <small className={j.onDuty ? s.onDuty : undefined} data-duty={j.onDuty ? "on" : "off"}>
                            · {j.onDuty ? t("jbOnDuty") : t("jbOffDuty")}
                          </small>
                        </div>
                        <div className={s.sub}>{rankLine(j.job)}</div>
                        <div className={s.rankBar}>
                          <i style={{ width: `${Math.round(rankProgress(j.xp) * 100)}%` }} />
                        </div>
                        <div className={s.sub} data-job-xp={j.xp}>
                          {xpLine(j.job)}
                        </div>
                        {nextLine(j.job) && (
                          <div className={s.sub} style={{ whiteSpace: "normal" }} data-job-next>
                            {nextLine(j.job)}
                          </div>
                        )}
                        {paidLine(j.job) && (
                          <div className={s.sub} data-job-paid>
                            {paidLine(j.job)}
                          </div>
                        )}
                      </div>
                      {quitting === j.job ? (
                        <div
                          className={s.atmBtns}
                          style={{ width: "100%", justifyContent: "flex-end", marginTop: 6, flexWrap: "wrap" }}
                          data-job-quit-sure
                        >
                          <span className={s.sub} style={{ alignSelf: "center", whiteSpace: "normal" }}>
                            {t("jbQuitSure").replace("{job}", JOBS[j.job].name[L])}
                          </span>
                          <button
                            type="button"
                            className={s.get}
                            data-nav
                            onClick={() => {
                              setQuitting(null);
                              w.send("jobs:quit", { job: j.job });
                            }}
                          >
                            {t("jbQuitYes")}
                          </button>
                          <button
                            type="button"
                            className={cx(s.get, s.later)}
                            data-nav
                            onClick={() => setQuitting(null)}
                          >
                            {t("jbKeep")}
                          </button>
                        </div>
                      ) : (
                        <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                          {j.onDuty ? (
                            <button
                              type="button"
                              className={s.get}
                              data-nav
                              onClick={() => w.send("jobs:duty", { job: j.job, on: false })}
                            >
                              {t("jbGoOff")}
                            </button>
                          ) : atPlace ? (
                            <button
                              type="button"
                              className={s.get}
                              data-nav
                              onClick={() => w.send("jobs:duty", { job: j.job, on: true })}
                            >
                              {t("jbGoOn")}
                            </button>
                          ) : (
                            <span className={s.sub} style={{ alignSelf: "center" }}>
                              {atLine(t("jbAt"), JOBS[j.job].place?.name[L] ?? "")}
                            </span>
                          )}
                          <button
                            type="button"
                            className={cx(s.get, s.later)}
                            data-nav
                            data-job-quit={j.job}
                            onClick={() => setQuitting(j.job)}
                          >
                            {t("jbQuit")}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {/* (plan 145) Transport's board and my load, when I'm hired there; anyone's own orders */}
          {held.includes("transport") && <TransportBoard />}
          <TransportOrders />
          {/* (plan 146) the police's board (the MDT): everyone's, more on duty */}
          <PoliceBoard />
          {/* (plan 147) the criminal's burner: hot cash, the contact's cars to order */}
          {held.includes("criminal") && <CrimeBurner />}
          {/* (plan 148) the builders' board: the contracts, mine */}
          {held.includes("builder") && <BuilderBoard />}
          {/* (plan 149) the detective's case: in hand, offered, the Mind Place */}
          {held.includes("detective") && <DetectiveBoard />}
          <div className={s.sec}>{t("jbOthers")}</div>
          <div className={cx(s.glass, s.list)}>
            {others.map((id) => {
              const d = JOBS[id];
              const why = hireWhy(held, id);
              const other = why === "apart" ? held.find((h) => hireWhy([h], id) === "apart") : undefined;
              return (
                <div key={id} className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-job={id}>
                  <span className={cx(s.si, s.t_jobs)} style={d.place ? undefined : { filter: "grayscale(1)" }}>
                    <Ic n="briefcase" />
                  </span>
                  <div className={s.col}>
                    <div className={s.nm}>{d.name[L]}</div>
                    <div className={s.sub} style={{ whiteSpace: "normal" }}>
                      {d.blurb[L]}
                    </div>
                    {xpOf(id) > 0 && <div className={s.sub}>{rankLine(id)}</div>}
                  </div>
                  <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                    {!d.place ? (
                      <span className={s.sub}>{t("jbSoon")}</span>
                    ) : other ? (
                      <span className={s.sub}>{t("jbApart").replace("{job}", JOBS[other].name[L])}</span>
                    ) : at === id ? (
                      <button type="button" className={s.get} data-nav onClick={() => w.send("jobs:hire", { job: id })}>
                        {t("jbHire")}
                      </button>
                    ) : (
                      <>
                        <span className={s.sub} style={{ alignSelf: "center" }}>
                          {atLine(t("jbAt"), d.place.name[L])}
                        </span>
                        {way(id)}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className={s.sub} style={{ whiteSpace: "normal", margin: "10px 4px" }}>
            {t("jbHint")}
          </div>
        </div>
      </div>
    </>
  );
}
