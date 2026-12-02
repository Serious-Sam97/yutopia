"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import { type BoardLoad, CARGO, CLASS_PLACES, KIND_NAME, KIND_RANK, LOAD_KINDS } from "@yutopia/shared/transport";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx } from "../ui";

// (plan 145) Transport in the phone's Jobs app: the board (on duty — any load open at my rank, a player's order first),
// my run (where it's at, give it back), and anyone's own orders (F5a: free — food to me, a parcel sent, a cab).

const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
const min = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} min`;

export function TransportBoard() {
  const w = useWorld();
  const view = useHud((h) => h.transport);
  const pt = lang() === "pt";
  const L = pt ? 1 : 0;
  // (asked when shown: the server sends it again as it changes while I'm looking)
  useEffect(() => {
    w?.send("transport:board", {});
  }, [w]);
  if (!w || !view) return null;
  const run = view.run;
  const line = (l: BoardLoad) => {
    const bits = [KIND_NAME[l.kind][L]];
    if (l.cargo) bits.push(`${l.n} × ${CARGO[l.cargo].name[L].toLowerCase()}`);
    bits.push(km(l.dist), min(l.time));
    if (l.needs) bits.push(`${pt ? "precisa" : "needs"} ${l.needs} (${CLASS_PLACES[l.needs]})`);
    return bits.join(" · ");
  };
  return (
    <>
      {run && (
        <>
          <div className={s.sec}>{pt ? "Sua carga" : "Your load"}</div>
          <div className={cx(s.glass, s.list)} data-transport-run={run.id}>
            <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }}>
              <div className={s.col}>
                <div className={s.nm}>{run.line}</div>
                <div className={s.sub} style={{ whiteSpace: "normal" }}>
                  {run.leg ? `${pt ? "Agora" : "Now"}: ${run.leg.name}` : ""} · {fmtMoney(run.pay)}
                  {run.own ? (pt ? " · seu veículo +15%" : " · your vehicle +15%") : ""}
                </div>
              </div>
              <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                <button
                  type="button"
                  className={cx(s.get, s.later)}
                  data-nav
                  onClick={() => w.send("transport:quit", {})}
                >
                  {pt ? "Devolver" : "Give it back"}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
      {view.duty && (
        <>
          <div className={s.sec}>
            {pt ? "Quadro de cargas" : "The board"} ·{" "}
            {LOAD_KINDS.filter((k) => view.kinds.includes(k))
              .map((k) => KIND_NAME[k][L])
              .join(", ")}
          </div>
          <div className={cx(s.glass, s.list)} data-transport-board>
            {view.board.length === 0 && (
              <div className={s.sub} style={{ padding: 10 }}>
                {pt ? "Nada agora." : "Nothing just now."}
              </div>
            )}
            {view.board.map((l) => {
              const open = view.kinds.includes(l.kind);
              return (
                <div key={l.id} className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-load={l.kind}>
                  <div className={s.col}>
                    <div className={s.nm}>
                      {l.from.name} → {l.to[l.to.length - 1]?.name}
                      {l.to.length > 1 ? ` (${l.to.length})` : ""}
                      {l.player ? (
                        <small>
                          {" "}
                          · {pt ? "pedido de" : "order from"} {l.who}
                        </small>
                      ) : null}
                    </div>
                    <div className={s.sub} style={{ whiteSpace: "normal" }}>
                      {line(l)}
                    </div>
                  </div>
                  <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                    <span className={s.sub} style={{ alignSelf: "center" }}>
                      {fmtMoney(l.pay)} · {l.xp} XP
                    </span>
                    {open ? (
                      <button
                        type="button"
                        className={s.get}
                        data-nav
                        disabled={!!run}
                        onClick={() => w.send("transport:take", { id: l.id })}
                      >
                        {pt ? "Pegar" : "Take"}
                      </button>
                    ) : (
                      <span className={s.sub}>{pt ? `Nível ${KIND_RANK[l.kind]}` : `Rank ${KIND_RANK[l.kind]}`}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

/** (F5a) anyone's own order: free; a driver on duty takes it, or the town's courier. */
export function TransportOrders() {
  const w = useWorld();
  const pt = lang() === "pt";
  const [to, setTo] = useState("");
  if (!w) return null;
  const places = (w.G?.BUILDINGS ?? []).filter(
    (b) => !b.key.startsWith("strike-") && !b.key.startsWith("bus-") && b.kind !== "shelter" && b.kind !== "silo",
  );
  return (
    <>
      <div className={s.sec}>{pt ? "Pedir" : "Order"}</div>
      <div className={cx(s.glass, s.list)} data-transport-orders>
        <div className={s.row} style={{ cursor: "default", flexWrap: "wrap", gap: 6 }}>
          <button type="button" className={s.get} data-nav onClick={() => w.send("transport:order", { kind: "food" })}>
            {pt ? "Pedir comida (até mim)" : "Order food (to me)"}
          </button>
          <select
            value={to}
            onChange={(e) => setTo(e.target.value)}
            style={{
              flex: 1,
              minWidth: 140,
              background: "transparent",
              color: "inherit",
              border: "1px solid rgba(255,255,255,.25)",
              borderRadius: 8,
              padding: "4px 6px",
            }}
            aria-label={pt ? "Para onde" : "Where to"}
          >
            <option value="">{pt ? "Para onde…" : "Where to…"}</option>
            {places.map((b) => (
              <option key={b.key} value={b.key}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={s.get}
            data-nav
            disabled={!to}
            onClick={() => w.send("transport:order", { kind: "parcels", to })}
          >
            {pt ? "Enviar encomenda" : "Send a parcel"}
          </button>
          <button
            type="button"
            className={s.get}
            data-nav
            disabled={!to}
            onClick={() => w.send("transport:order", { kind: "taxi", to })}
          >
            {pt ? "Chamar táxi" : "Call a taxi"}
          </button>
        </div>
      </div>
    </>
  );
}
