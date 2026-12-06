"use client";

import { NICO_TOPICS, NICO_WORDS } from "@yutopia/shared/crime";
import { fmtMoney, JOBS, rankOf } from "@yutopia/shared/jobs";
import { type ReactNode, useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { CHOP_YARD, CONTACT_AT, FENCE_AT, orderName, orderWhere } from "@/world/crime-math";
import { clock } from "@/world/law-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx } from "../ui";
import { type BoardPart, useJt } from "./job-words";

// (plan 147 F4a) The burner — the job's app for a hired criminal (plan 173 phase 8: the hot cash and the car list its
// main screen; the contact's texts, what to ask him and the how a level down, More): what's hot on me (the fence cleans it at the
// chop shop, his cut kept), the contact's list of cars to order (rank 2 up: a kind and a colour, where it was seen, its
// pay; taken — its clock, the way to the car and to the chop shop, given up), where the contact and the fence are. The
// server sends the list when it changes for me; asked once when shown. (plan 153 phase 6) The burner's a black candybar
// in my hand while it's open (crime:burner); the contact's orders and tips come as his texts — a thread.

const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x, y, name } } }));

export function CrimeBurner({ part = "all" }: { part?: BoardPart }) {
  const w = useWorld();
  const jt = useJt();
  const board = useHud((h) => h.crimeBoard);
  const self = useHud((h) => h.crime);
  // (plan 170 phase 14) what Nico's said: at his table (asked), on the burner (a warning)
  const texts = useHud((h) => h.crimeTexts);
  const job = useHud((h) => h.jobs.find((j) => j.job === "criminal"));
  const [, tick] = useState(0);
  useEffect(() => {
    w?.send("crime:board", {});
    w?.send("crime:burner", { on: true });
    return () => w?.send("crime:burner", { on: false });
  }, [w]);
  // (my order's clock)
  useEffect(() => {
    if (!self?.order) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [self?.order]);
  if (!w || !job?.hired) return null;
  const pt = lang() === "pt";
  const L = pt ? 1 : 0;
  const rank = rankOf(job.xp);
  const opensAt = board?.ordersAt ?? 2;
  const hot = self?.hot ?? 0;
  const orders = board?.orders ?? [];
  const now = Date.now();
  const main = part !== "more";
  const more = part !== "main";
  const chop = jt("jcChop");
  const btn = (label: string, on: () => void, primary = false, data?: string) => (
    <button type="button" className={primary ? s.get : cx(s.get, s.later)} data-nav data-burner={data} onClick={on}>
      {label}
    </button>
  );
  const tips = board?.tips;
  return (
    <>
      <div className={s.sec}>{jt("jcBurner", { job: JOBS.criminal.name[L] })}</div>
      {main && (
        <>
          <div className={cx(s.glass, s.list)} data-crime-burner>
            <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-crime-hot={hot}>
              <div className={s.col}>
                <div className={s.nm}>
                  {jt("jcHot")} <small style={{ color: hot > 0 ? "#e0705e" : undefined }}>{fmtMoney(hot)}</small>
                </div>
                <div className={s.sub} style={{ whiteSpace: "normal" }}>
                  {jt("jcFenceLine", { fence: FENCE_AT.name })}
                </div>
              </div>
              <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                {btn(jt("jcToFence"), () => waypoint(FENCE_AT.x, FENCE_AT.y, FENCE_AT.name))}
              </div>
            </div>
          </div>
          <div className={cx(s.glass, s.list)} data-crime-orders style={{ padding: "8px 8px 10px" }}>
            <div className={s.sub} style={{ padding: "0 2px 6px", textAlign: "center" }}>
              {jt("jcOrders")}
            </div>
            {rank < opensAt ? (
              <Bubble>{jt("jcFromRank", { n: opensAt, title: JOBS.criminal.ranks[opensAt - 1]?.[L] ?? "" })}</Bubble>
            ) : orders.length === 0 ? (
              <Bubble>{jt("jcEmpty")}</Bubble>
            ) : (
              orders.map((o) => (
                <div key={o.id} data-crime-order={o.id}>
                  <Bubble>
                    {jt("jcNeed", { car: orderName(o, pt), where: orderWhere(o, pt), pay: fmtMoney(o.pay) })}
                    {o.mine && (
                      <div style={{ marginTop: 4, color: "#f3d27a" }}>{jt("jcYours", { t: clock(o.until - now) })}</div>
                    )}
                  </Bubble>
                  <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", margin: "2px 0 8px" }}>
                    {o.mine ? (
                      <>
                        {btn(jt("jcTheCar"), () => waypoint(o.x, o.y, orderName(o, pt)))}
                        {btn(chop, () => waypoint(CHOP_YARD.x, CHOP_YARD.y, chop))}
                        {btn(jt("jaGiveUp"), () => w.send("crime:drop", {}), false, "drop")}
                      </>
                    ) : (
                      <>
                        {btn(jt("jaShow"), () => waypoint(o.x, o.y, orderName(o, pt)))}
                        {!self?.order &&
                          (job.onDuty ? (
                            btn(jt("jaTake"), () => w.send("crime:order", { id: o.id }), true, "take")
                          ) : (
                            <span className={s.sub} style={{ alignSelf: "center" }}>
                              {jt("jaOnDutyToTake")}
                            </span>
                          ))}
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
      {more && (
        <>
          <div className={cx(s.glass, s.list)} data-crime-texts style={{ padding: "8px 8px 10px" }}>
            <div className={s.sub} style={{ padding: "0 2px 6px", textAlign: "center" }}>
              {jt("jcTexts", { who: CONTACT_AT.name })}
            </div>
            {tips && (tips.till || tips.mark) && (
              <Bubble data="tips">
                {[
                  tips.till ? jt("jcTill", { till: tips.till }) : "",
                  tips.mark
                    ? tips.markAt
                      ? jt("jcMarkAt", { mark: tips.mark, at: tips.markAt })
                      : jt("jcMark", { mark: tips.mark })
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              </Bubble>
            )}
            {texts.map((t) => (
              <div key={`${t.topic}:${t.at}`} data-crime-text={t.topic}>
                <Bubble>
                  <span style={t.topic === "warn" ? { color: "#e0705e" } : undefined}>{pt ? t.pt : t.en}</span>
                </Bubble>
                {t.way && (
                  <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", margin: "2px 0 8px" }}>
                    {btn(jt("jaShow"), () => t.way && waypoint(t.way.x, t.way.y, t.way.name))}
                  </div>
                )}
              </div>
            ))}
            {/* (asked at his table: he answers aloud, and it's kept here) */}
            <div className={s.atmBtns} style={{ width: "100%", flexWrap: "wrap", margin: "2px 0 8px" }} data-crime-nico>
              {NICO_TOPICS.map((k) => (
                <span key={k}>
                  {btn(NICO_WORDS[k][L], () => w.send("crime:nico", { topic: k }), false, `nico-${k}`)}
                </span>
              ))}
            </div>
            <Bubble>{jt("jcHow")}</Bubble>
          </div>
          <div className={s.sub} style={{ whiteSpace: "normal", margin: "6px 4px 10px" }}>
            {jt("jcContactLine", { who: CONTACT_AT.name })}
          </div>
        </>
      )}
    </>
  );
}

/** (plan 153) one of the contact's texts: a grey bubble on the left */
function Bubble({ children, data }: { children: ReactNode; data?: string }) {
  return (
    <div
      data-crime-text={data}
      style={{
        maxWidth: "88%",
        margin: "0 0 6px",
        padding: "7px 10px",
        borderRadius: "12px 12px 12px 3px",
        background: "rgba(255,255,255,.09)",
        fontSize: "calc(13px * var(--ts, 1))",
        lineHeight: 1.35,
        whiteSpace: "normal",
      }}
    >
      {children}
    </div>
  );
}
