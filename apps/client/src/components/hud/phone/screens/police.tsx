"use client";

import { rankOf } from "@yutopia/shared/jobs";
import { callUnits, KIT, type LawCall } from "@yutopia/shared/law";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { ago, crimeName, pick, starsText } from "@/world/law-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx } from "../ui";
import { type BoardPart, useJt } from "./job-words";

// (plan 146) The police's MDT — the job's app (plan 173 phase 8): the calls, the wanted and how many officers are out
// its main screen; on duty, the stolen cars' plates, the radio, the Chief's orders, the records and the evidence a level
// down (More). The server sends the board as it changes; asked once when shown.

const callState = (c: LawCall) => `jp_${c.state === "closed" ? (c.end ?? "gone") : (c.state ?? "open")}` as "jp_open";
const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x, y, name } } }));

export function PoliceBoard({ part = "all" }: { part?: BoardPart }) {
  const w = useWorld();
  const jt = useJt();
  const board = useHud((h) => h.lawBoard);
  const duty = useHud((h) => h.jobs.some((j) => j.job === "police" && j.hired && j.onDuty));
  const mine = useHud((h) => h.lawCall);
  const [find, setFind] = useState("");
  const rank = useHud((h) => rankOf(h.jobs.find((j) => j.job === "police")?.xp ?? 0));
  const [, tick] = useState(0);
  useEffect(() => {
    w?.send("law:board", {});
  }, [w]);
  // (the "ago"s, kept fresh)
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, []);
  if (!w || !board) return null;
  const pt = lang() === "pt";
  const now = Date.now();
  const calls = [...board.calls].reverse();
  const main = part !== "more";
  const more = part !== "main";
  return (
    <>
      {main && (
        <>
          <div className={s.sec}>
            {jt("jpOut", { n: board.officers })}
            {board.npcOfficers > 0 ? ` + ${board.npcOfficers} NPC` : ""}
          </div>
          <div className={cx(s.glass, s.list)} data-police-calls>
            <div className={s.sub} style={{ padding: "8px 10px 0" }}>
              {jt("jpCalls")}
            </div>
            {calls.length === 0 && (
              <div className={s.sub} style={{ padding: 10 }}>
                {jt("jpNoCalls")}
              </div>
            )}
            {calls.map((c) => (
              <div key={c.id} className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-police-call={c.id}>
                <div className={s.col}>
                  <div className={s.nm}>
                    {crimeName(c.kind, pt)} <small style={{ color: "#e0b040" }}>{starsText(c.stars)}</small>{" "}
                    <small data-call-state={c.state ?? "open"} style={{ opacity: 0.7 }}>
                      P{c.priority ?? 1} · {jt(callState(c))}
                    </small>
                  </div>
                  <div className={s.sub} style={{ whiteSpace: "normal" }}>
                    {/* (plan 152: where — a place's name — and by whom come in both languages, "en\x1fpt") */}
                    {pick(c.where, pt)} · {c.name} · {ago(now - c.at, pt)}
                    {/* (plan 153: a shop's alarm comes in both languages, "en\x1fpt") */}
                    {c.by ? ` · ${jt("jpBy", { who: pick(c.by, pt) })}` : ""}
                    {c.known ? ` · ${pick(c.known, pt)}` : ""}
                    {c.takers?.length ? ` · ${c.takers.map((t) => t.name).join(", ")}` : ""}
                  </div>
                </div>
                {duty && c.state !== "closed" && (
                  <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                    {(mine?.id === c.id || (c.takers?.length ?? 0) < callUnits(c.priority ?? 1)) && (
                      <button
                        type="button"
                        className={s.get}
                        data-nav
                        data-call-take={c.id}
                        onClick={() => w.send("law:take", { id: c.id })}
                      >
                        {mine?.id === c.id ? jt("jpDrop") : jt("jpTake")}
                      </button>
                    )}
                    {rank >= KIT.send && (
                      <button
                        type="button"
                        className={cx(s.get, s.later)}
                        data-nav
                        data-call-send={c.id}
                        onClick={() => w.send("law:send", { id: c.id })}
                      >
                        {jt("jpSend")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={cx(s.get, s.later)}
                      data-nav
                      onClick={() => waypoint(c.x, c.y, crimeName(c.kind, pt))}
                    >
                      {jt("jpWaypoint")}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className={cx(s.glass, s.list)} data-police-wanted>
            <div className={s.sub} style={{ padding: "8px 10px 0" }}>
              {jt("jpWanted")}
            </div>
            {board.wanted.length === 0 && (
              <div className={s.sub} style={{ padding: 10 }}>
                {jt("jpNoOne")}
              </div>
            )}
            {board.wanted.map((q) => (
              <div
                key={q.uid}
                className={s.row}
                style={{ cursor: "default", flexWrap: "wrap" }}
                data-police-wanted-row={q.uid}
              >
                <div className={s.col}>
                  <div className={s.nm}>
                    {q.name} <small style={{ color: "#e0b040" }}>{starsText(q.stars, true)}</small>
                  </div>
                  <div className={s.sub}>
                    {q.cuffed ? jt("jpCuffed") : q.seen ? jt("jpInSight") : jt("jpSearched", { r: q.r })}
                    {/* (plan 169 phase 16) as described, what for, their priors — an officer's */}
                    {duty && (
                      <>
                        {" · "}
                        {q.car ? jt("jpInCar") : jt("jpOnFoot")}
                        {q.charges?.length ? ` · ${q.charges.map((k) => crimeName(k, pt)).join(", ")}` : ""}
                        {q.priors ? ` · ${jt("jpPriors", { n: q.priors })}` : ""}
                      </>
                    )}
                  </div>
                </div>
                {duty && !q.cuffed && (
                  <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                    <button
                      type="button"
                      className={cx(s.get, s.later)}
                      data-nav
                      onClick={() => waypoint(q.x, q.y, q.name)}
                    >
                      {jt("jpCircle")}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {more && !duty && part === "more" && (
        <div className={s.sub} style={{ padding: 10, whiteSpace: "normal" }}>
          {jt("jaOffDuty")}
        </div>
      )}
      {more && duty && (
        <div className={cx(s.glass, s.list)} data-police-plates>
          <div className={s.sub} style={{ padding: "8px 10px 0" }}>
            {jt("jpPlates")}
          </div>
          {board.plates.length === 0 && (
            <div className={s.sub} style={{ padding: 10 }}>
              {jt("jpNone")}
            </div>
          )}
          {board.plates.map((q) => (
            <div key={q.id} className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-police-plate={q.id}>
              <div className={s.col}>
                {/* (plan 152: the plate on the car; where it was last seen — by an officer — and when) */}
                <div className={s.nm}>
                  {q.plate} <small>· {q.kind}</small>
                </div>
                <div className={s.sub}>
                  {jt("jpTakenAgo", { ago: ago(now - q.at, pt) })} ·{" "}
                  {q.seen ? jt("jpSeenAgo", { ago: ago(now - q.seen, pt) }) : jt("jpNotSeen")}
                </div>
              </div>
              {q.seen > 0 && (
                <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                  <button
                    type="button"
                    className={cx(s.get, s.later)}
                    data-nav
                    onClick={() => waypoint(q.x, q.y, q.plate)}
                  >
                    {jt("jpLastSeen")}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {/* (plan 169 phase 13) the radio: backup, and where I stand on the air */}
      {more && duty && (
        <div
          className={s.atmBtns}
          style={{ justifyContent: "flex-end", margin: "6px 0", flexWrap: "wrap" }}
          data-police-radio
        >
          <button type="button" className={s.get} data-nav onClick={() => w.send("law:backup", {})}>
            {jt("jpBackup")}
          </button>
          {(["enroute", "scene", "code4"] as const).map((code) => (
            <button
              type="button"
              key={code}
              className={cx(s.get, s.later)}
              data-nav
              data-police-status={code}
              onClick={() => w.send("law:status", { code })}
            >
              {code === "scene" ? jt("jpOnScene") : jt(`jp_${code}`)}
            </button>
          ))}
        </div>
      )}
      {/* (plan 169 phase 11, F10a) the Chief's orders to the units */}
      {more && duty && rank >= KIT.orders && (
        <div className={s.atmBtns} style={{ justifyContent: "flex-end", margin: "6px 0" }} data-police-orders>
          <button type="button" className={s.get} data-nav onClick={() => w.send("law:units", { order: "block" })}>
            {jt("jpBlock")}
          </button>
          <button
            type="button"
            className={cx(s.get, s.later)}
            data-nav
            onClick={() => w.send("law:units", { order: "down" })}
          >
            {jt("jpStandDown")}
          </button>
        </div>
      )}
      {/* (plan 152 phase 3) the records: who was booked, for what, by whom, when (the last of them, newest first) */}
      {more && duty && (
        <div className={cx(s.glass, s.list)} data-police-records>
          <div className={s.sub} style={{ padding: "8px 10px 0" }}>
            {jt("jpRecords")}
          </div>
          {(board.records ?? []).length === 0 && (
            <div className={s.sub} style={{ padding: 10 }}>
              {jt("jpNoRecords")}
            </div>
          )}
          {/* (plan 169 phase 16) the records searched by name */}
          <input
            style={{
              margin: "6px 10px",
              width: "calc(100% - 20px)",
              padding: "5px 8px",
              borderRadius: 8,
              border: "1px solid rgba(255,255,255,.18)",
              background: "rgba(0,0,0,.25)",
              color: "inherit",
              font: "inherit",
            }}
            placeholder={jt("jpFind")}
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            data-nav
            data-police-find
          />
          {[...(board.records ?? [])]
            .reverse()
            .filter((r) => !find.trim() || r.name.toLowerCase().includes(find.trim().toLowerCase()))
            .map((r) => (
              <div key={`${r.uid}:${r.at}`} className={s.row} style={{ cursor: "default" }} data-police-record={r.uid}>
                <div className={s.col}>
                  <div className={s.nm}>
                    {r.name} <small style={{ color: "#e0b040" }}>{starsText(r.stars, true)}</small>
                  </div>
                  <div className={s.sub} style={{ whiteSpace: "normal" }}>
                    {r.charges.map((k) => crimeName(k, pt)).join(", ") || jt("jpNoCharge")} ·{" "}
                    {jt("jpBy", { who: pick(r.by, pt) })} · {ago(now - r.at, pt)}
                  </div>
                </div>
              </div>
            ))}
        </div>
      )}
      {/* (plan 169 phase 10) the evidence cage: what was taken at a booking, its shelf */}
      {more && duty && (board.evidence ?? []).length > 0 && (
        <div className={cx(s.glass, s.list)} data-police-evidence>
          <div className={s.sub} style={{ padding: "8px 10px 0" }}>
            {jt("jpEvidence")}
          </div>
          {[...(board.evidence ?? [])].reverse().map((e) => (
            <div key={`${e.n}:${e.at}`} className={s.row} style={{ cursor: "default" }} data-police-shelf={e.n}>
              <div className={s.col}>
                <div className={s.nm}>
                  {jt("jpShelf", { n: e.n })} <small>{e.what}</small>
                </div>
                <div className={s.sub}>
                  {e.name} · {ago(now - e.at, pt)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
