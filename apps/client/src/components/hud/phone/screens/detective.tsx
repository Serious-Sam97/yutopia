"use client";

import { fmtMoney, JOBS, rankOf } from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { caseProgress, stageName } from "@/world/case-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx } from "../ui";
import { type BoardPart, useJt } from "./job-words";

// (plan 149) The detective's page — Cases, the job's app (plan 173 phase 8: the offer and the case its main screen; the
// how and the editor a level down, More) (hired): the case in hand (its title, its stage, how far,
// the Mind Place, the scene or the lair on the map, given up), a client's offer waiting (taken or turned down here as
// by the client's side), the agency's ways (cases come on duty from the office's clients; the kit at the Lobby's
// reception; the War Room's wall). Admins: God mode's case editor. The server sends my case when it changes; asked
// once when shown.

const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x: Math.round(x), y: Math.round(y), name } } }));

export function DetectiveBoard({ part = "all" }: { part?: BoardPart }) {
  const w = useWorld();
  const jt = useJt();
  const v = useHud((h) => h.case);
  const offer = useHud((h) => h.caseOffer);
  const admin = useHud((h) => h.isAdmin);
  const job = useHud((h) => h.jobs.find((j) => j.job === "detective"));
  const [asked, setAsked] = useState<number[]>([]);
  const offerId = offer?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new offer, nothing asked yet
  useEffect(() => setAsked([]), [offerId]);
  useEffect(() => {
    w?.send("case:mine", {});
  }, [w]);
  if (!w || !job?.hired) return null;
  const pt = lang() === "pt";
  const L = pt ? 1 : 0;
  const rank = rankOf(job.xp);
  const btn = (label: string, on: () => void, primary = false, data?: string) => (
    <button type="button" className={primary ? s.get : cx(s.get, s.later)} data-nav data-case-btn={data} onClick={on}>
      {label}
    </button>
  );
  const panel = (kind: "mind" | "case-editor") => {
    w.phone?.setOpen(false);
    hud.set({ panel: { kind, objectId: "" } });
  };
  return (
    <>
      <div className={s.sec}>{jt("jdCase", { job: JOBS.detective.name[L] })}</div>
      <div className={cx(s.glass, s.list)} data-case-board>
        {part !== "more" && offer && offer.until > Date.now() && (
          <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-case-phone-offer={offer.id}>
            <div className={s.col}>
              <div className={s.nm}>
                {offer.title[L]} <small>· {offer.client.name}</small>
              </div>
              <div className={s.sub} style={{ whiteSpace: "normal" }}>
                “{offer.brief[L]}”
              </div>
            </div>
            {/* (plan 172 phase 12, the rest) what may be asked first — here too */}
            {offer.asks?.map((q, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the three questions, fixed
              <div key={i} className={s.sub} style={{ whiteSpace: "normal", width: "100%", marginTop: 6 }}>
                {asked.includes(i) ? (
                  <>
                    <div style={{ opacity: 0.7 }}>{q.q[L]}</div>
                    <div>“{q.a[L]}”</div>
                  </>
                ) : (
                  btn(
                    q.q[L],
                    () => {
                      setAsked((was) => [...was, i]);
                      w.send("case:offer:ask", { n: i });
                    },
                    false,
                    `ask-${i}`,
                  )
                )}
              </div>
            ))}
            <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
              {btn(jt("jdDecline"), () => w.send("case:offer", { accept: false }), false, "decline")}
              {btn(jt("jdAccept"), () => w.send("case:offer", { accept: true }), true, "accept")}
            </div>
          </div>
        )}
        {part === "more" ? null : v ? (
          <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-case-phone={v.id}>
            <div className={s.col}>
              <div className={s.nm}>
                {v.title[L]} <small>· {fmtMoney(v.pay)}</small>
              </div>
              <div className={s.sub} style={{ whiteSpace: "normal" }}>
                {stageName(v.stage, pt)} · {v.client.name}
                {v.by !== (w.room?.state.players.get(w.room.sessionId)?.uid ?? -1) ? ` · ${v.byName}` : ""}
              </div>
              <div className={s.rankBar}>
                <i style={{ width: `${Math.round(caseProgress(v) * 100)}%` }} />
              </div>
            </div>
            <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
              {v.stage === "found" && v.creature.lair
                ? btn(jt("jdLair"), () => {
                    const lair = v.creature.lair;
                    if (lair) waypoint(lair.x, lair.y, lair.name[L]);
                  })
                : btn(jt("jdScene"), () => waypoint(v.scene.x, v.scene.y, v.title[L]))}
              {btn(jt("jdMind"), () => panel("mind"), true, "mind")}
              {v.stage !== "won" && btn(jt("jaGiveUp"), () => w.send("case:drop", {}), false, "drop")}
            </div>
          </div>
        ) : (
          !offer && (
            <div className={s.sub} style={{ padding: 10, whiteSpace: "normal" }}>
              {job.onDuty ? jt("jdNoCase") : jt("jdOffDuty")}
            </div>
          )
        )}
        {part !== "main" && (
          <div className={s.sub} style={{ padding: "4px 10px 10px", whiteSpace: "normal" }}>
            {jt("jdHow", { n: rank })}
          </div>
        )}
        {part !== "main" && admin && (
          <div className={s.atmBtns} style={{ justifyContent: "flex-end", padding: "0 10px 10px" }}>
            {btn(jt("jdWritten"), () => panel("case-editor"), false, "editor")}
          </div>
        )}
      </div>
    </>
  );
}
