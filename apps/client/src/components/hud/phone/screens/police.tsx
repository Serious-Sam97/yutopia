"use client";

import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { ago, crimeName, starsText } from "@/world/law-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx } from "../ui";

// (plan 146) The police in the phone's Jobs app — the MDT: the town's board for everyone (the calls, the wanted, how
// many officers are out); on duty, the stolen cars' plates too, and a waypoint to each. The server sends the board as
// it changes; asked once when shown.

const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x, y, name } } }));

export function PoliceBoard() {
  const w = useWorld();
  const board = useHud((h) => h.lawBoard);
  const duty = useHud((h) => h.jobs.some((j) => j.job === "police" && j.hired && j.onDuty));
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
  return (
    <>
      <div className={s.sec}>
        {pt ? "Polícia" : "Police"} · {pt ? "na rua" : "out"}: {board.officers}
        {board.npcOfficers > 0 ? ` + ${board.npcOfficers} NPC` : ""}
      </div>
      <div className={cx(s.glass, s.list)} data-police-calls>
        <div className={s.sub} style={{ padding: "8px 10px 0" }}>
          {pt ? "Chamadas" : "Calls"}
        </div>
        {calls.length === 0 && (
          <div className={s.sub} style={{ padding: 10 }}>
            {pt ? "Nenhuma chamada." : "No calls."}
          </div>
        )}
        {calls.map((c) => (
          <div key={c.id} className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-police-call={c.id}>
            <div className={s.col}>
              <div className={s.nm}>
                {crimeName(c.kind, pt)} <small style={{ color: "#e0b040" }}>{starsText(c.stars)}</small>
              </div>
              <div className={s.sub} style={{ whiteSpace: "normal" }}>
                {c.where} · {c.name} · {ago(now - c.at, pt)}
                {c.by ? ` · ${pt ? "por" : "by"} ${c.by}` : ""}
              </div>
            </div>
            {duty && (
              <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                <button
                  type="button"
                  className={cx(s.get, s.later)}
                  data-nav
                  onClick={() => waypoint(c.x, c.y, crimeName(c.kind, pt))}
                >
                  {pt ? "Marcar no mapa" : "Set waypoint"}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className={cx(s.glass, s.list)} data-police-wanted>
        <div className={s.sub} style={{ padding: "8px 10px 0" }}>
          {pt ? "Procurados" : "Wanted"}
        </div>
        {board.wanted.length === 0 && (
          <div className={s.sub} style={{ padding: 10 }}>
            {pt ? "Ninguém." : "No one."}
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
                {q.cuffed
                  ? pt
                    ? "algemado"
                    : "cuffed"
                  : q.seen
                    ? pt
                      ? "à vista"
                      : "in sight"
                    : pt
                      ? `buscas num raio de ${q.r} m`
                      : `searched for within ${q.r} m`}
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
                  {pt ? "Ir ao círculo" : "Waypoint to circle"}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {duty && (
        <div className={cx(s.glass, s.list)} data-police-plates>
          <div className={s.sub} style={{ padding: "8px 10px 0" }}>
            {pt ? "Placas roubadas" : "Stolen plates"}
          </div>
          {board.plates.length === 0 && (
            <div className={s.sub} style={{ padding: 10 }}>
              {pt ? "Nenhuma." : "None."}
            </div>
          )}
          {board.plates.map((q) => (
            <div key={q.id} className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-police-plate={q.id}>
              <div className={s.col}>
                <div className={s.nm}>
                  {q.id.slice(-6).toUpperCase()} <small>· {q.kind}</small>
                </div>
                <div className={s.sub}>
                  {pt ? "visto" : "seen"} {ago(now - q.at, pt)}
                </div>
              </div>
              <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                <button
                  type="button"
                  className={cx(s.get, s.later)}
                  data-nav
                  onClick={() => waypoint(q.x, q.y, q.id.slice(-6).toUpperCase())}
                >
                  {pt ? "Último lugar" : "Last seen"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
