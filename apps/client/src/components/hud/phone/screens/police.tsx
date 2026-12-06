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

// (plan 146) The police in the phone's Jobs app — the MDT: the town's board for everyone (the calls, the wanted, how
// many officers are out); on duty, the stolen cars' plates too, and a waypoint to each. The server sends the board as
// it changes; asked once when shown.

const STATE: Record<string, [string, string]> = {
  open: ["open", "aberta"],
  taken: ["en route", "a caminho"],
  scene: ["on scene", "no local"],
  arrest: ["closed: arrest", "encerrada: prisão"],
  ticket: ["closed: cited", "encerrada: autuado"],
  warned: ["closed: warned", "encerrada: advertido"],
  gone: ["closed: gone", "encerrada: evadiu-se"],
  false: ["closed: unfounded", "encerrada: improcedente"],
};
const callState = (c: LawCall, pt: boolean) =>
  STATE[c.state === "closed" ? (c.end ?? "gone") : (c.state ?? "open")][pt ? 1 : 0];
const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x, y, name } } }));

export function PoliceBoard() {
  const w = useWorld();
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
                {crimeName(c.kind, pt)} <small style={{ color: "#e0b040" }}>{starsText(c.stars)}</small>{" "}
                <small data-call-state={c.state ?? "open"} style={{ opacity: 0.7 }}>
                  P{c.priority ?? 1} · {callState(c, pt)}
                </small>
              </div>
              <div className={s.sub} style={{ whiteSpace: "normal" }}>
                {/* (plan 152: where — a place's name — and by whom come in both languages, "en\x1fpt") */}
                {pick(c.where, pt)} · {c.name} · {ago(now - c.at, pt)}
                {/* (plan 153: a shop's alarm comes in both languages, "en\x1fpt") */}
                {c.by ? ` · ${pt ? "por" : "by"} ${pick(c.by, pt)}` : ""}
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
                    data-call-take={c.id}
                    onClick={() => w.send("law:take", { id: c.id })}
                  >
                    {mine?.id === c.id ? (pt ? "Largar" : "Drop") : pt ? "Assumir" : "Take"}
                  </button>
                )}
                {rank >= KIT.send && (
                  <button
                    type="button"
                    className={cx(s.get, s.later)}
                    data-call-send={c.id}
                    onClick={() => w.send("law:send", { id: c.id })}
                  >
                    {pt ? "Mandar viatura" : "Send a unit"}
                  </button>
                )}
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
                {/* (plan 169 phase 16) as described, what for, their priors — an officer's */}
                {duty && (
                  <>
                    {" · "}
                    {q.car ? (pt ? "de carro" : "in a car") : pt ? "a pé" : "on foot"}
                    {q.charges?.length ? ` · ${q.charges.map((k) => crimeName(k, pt)).join(", ")}` : ""}
                    {q.priors ? ` · ${q.priors} ${pt ? "antecedente(s)" : "prior(s)"}` : ""}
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
                {/* (plan 152: the plate on the car; where it was last seen — by an officer — and when) */}
                <div className={s.nm}>
                  {q.plate} <small>· {q.kind}</small>
                </div>
                <div className={s.sub}>
                  {pt ? "roubado" : "taken"} {ago(now - q.at, pt)} ·{" "}
                  {q.seen
                    ? `${pt ? "visto" : "seen"} ${ago(now - q.seen, pt)}`
                    : pt
                      ? "não visto desde então"
                      : "not seen since"}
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
                    {pt ? "Último lugar" : "Last seen"}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {/* (plan 169 phase 13) the radio: backup, and where I stand on the air */}
      {duty && (
        <div
          className={s.atmBtns}
          style={{ justifyContent: "flex-end", margin: "6px 0", flexWrap: "wrap" }}
          data-police-radio
        >
          <button type="button" className={s.get} onClick={() => w.send("law:backup", {})}>
            {pt ? "Pedir apoio (O)" : "Call backup (O)"}
          </button>
          {(["enroute", "scene", "code4"] as const).map((code) => (
            <button
              type="button"
              key={code}
              className={cx(s.get, s.later)}
              data-police-status={code}
              onClick={() => w.send("law:status", { code })}
            >
              {code === "enroute"
                ? pt
                  ? "A caminho"
                  : "En route"
                : code === "scene"
                  ? pt
                    ? "No local"
                    : "On scene"
                  : pt
                    ? "Código 4"
                    : "Code 4"}
            </button>
          ))}
        </div>
      )}
      {/* (plan 169 phase 11, F10a) the Chief's orders to the units */}
      {duty && rank >= KIT.orders && (
        <div className={s.atmBtns} style={{ justifyContent: "flex-end", margin: "6px 0" }} data-police-orders>
          <button type="button" className={s.get} onClick={() => w.send("law:units", { order: "block" })}>
            {pt ? "Barreira aqui" : "Block here"}
          </button>
          <button type="button" className={cx(s.get, s.later)} onClick={() => w.send("law:units", { order: "down" })}>
            {pt ? "Recolher viaturas" : "Stand down"}
          </button>
        </div>
      )}
      {/* (plan 152 phase 3) the records: who was booked, for what, by whom, when (the last of them, newest first) */}
      {duty && (
        <div className={cx(s.glass, s.list)} data-police-records>
          <div className={s.sub} style={{ padding: "8px 10px 0" }}>
            {pt ? "Fichas" : "Records"}
          </div>
          {(board.records ?? []).length === 0 && (
            <div className={s.sub} style={{ padding: 10 }}>
              {pt ? "Nenhuma ficha." : "No records."}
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
            placeholder={pt ? "Buscar por nome" : "Search by name"}
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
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
                    {r.charges.map((k) => crimeName(k, pt)).join(", ") || (pt ? "sem acusação" : "no charge")} ·{" "}
                    {pt ? "por" : "by"} {pick(r.by, pt)} · {ago(now - r.at, pt)}
                  </div>
                </div>
              </div>
            ))}
        </div>
      )}
      {/* (plan 169 phase 10) the evidence cage: what was taken at a booking, its shelf */}
      {duty && (board.evidence ?? []).length > 0 && (
        <div className={cx(s.glass, s.list)} data-police-evidence>
          <div className={s.sub} style={{ padding: "8px 10px 0" }}>
            {pt ? "Provas" : "Evidence"}
          </div>
          {[...(board.evidence ?? [])].reverse().map((e) => (
            <div key={`${e.n}:${e.at}`} className={s.row} style={{ cursor: "default" }} data-police-shelf={e.n}>
              <div className={s.col}>
                <div className={s.nm}>
                  {pt ? "Prateleira" : "Shelf"} {e.n} <small>{e.what}</small>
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
