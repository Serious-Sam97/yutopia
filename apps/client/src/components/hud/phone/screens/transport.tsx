"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import {
  type BoardLoad,
  CARGO,
  CLASS_NAME,
  dockLetter,
  EXPRESS,
  KIND_NAME,
  KIND_RANK,
  LOAD_KINDS,
  loadLine,
  payloadKg,
  placeName,
  stopName,
  VEHICLE_NAME,
} from "@yutopia/shared/transport";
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
    const bits = [l.express ? `${pt ? "EXPRESSA" : "EXPRESS"} · ${KIND_NAME[l.kind][L]}` : KIND_NAME[l.kind][L]];
    if (l.cargo) bits.push(`${l.n} × ${CARGO[l.cargo].name[L].toLowerCase()}`);
    // (plan 168 phase 13: what it is — its weight, whether it breaks, where it's loaded and left)
    if (l.cargo && (l.kind === "cargo" || l.n > 1)) bits.push(`${Math.round(payloadKg(l.cargo, l.n))} kg`);
    if (l.cargo && CARGO[l.cargo].frail >= 0.5) bits.push(pt ? "frágil" : "fragile");
    if (l.glass) bits.push(pt ? "vidro: em pé, amarrado, devagar" : "glass: on edge, strapped, slowly");
    if (l.hook) bits.push(pt ? "carreta pronta: engatar e soltar" : "drop-and-hook: a loaded trailer");
    else if (l.kind === "cargo" && (l.from.bay || l.to[0]?.bay))
      bits.push(pt ? "de ré na doca" : "back in at the dock");
    bits.push(km(l.dist), `${pt ? "prazo" : "time"} ${min(l.time)}`);
    // (plan 151 phase 0: what it needs, in my language; which of my own vehicles it fits)
    if (l.needs) bits.push(`${pt ? "veículo indicado:" : "vehicle advised:"} ${CLASS_NAME[l.needs][L]}`);
    if (l.fits?.length)
      bits.push(`${pt ? "cabe no seu" : "fits your"} ${l.fits.map((k) => VEHICLE_NAME[k]?.[L] ?? k).join(", ")}`);
    return bits.join(" · ");
  };
  /** why Take is greyed, if it is */
  const why = (l: BoardLoad): string =>
    l.mine
      ? pt
        ? "seu pedido"
        : "your own order"
      : run
        ? pt
          ? "termine a carga atual"
          : "finish your load first"
        : // (plan 168 F11a: its kind held back from me after failing one)
          l.held
          ? pt
            ? `retido pelo despacho · ${Math.ceil(l.held / 60_000)} min`
            : `held back by dispatch · ${Math.ceil(l.held / 60_000)} min`
          : "";
  return (
    <>
      {run && (
        <>
          <div className={s.sec}>{pt ? "Sua carga" : "Your load"}</div>
          <div className={cx(s.glass, s.list)} data-transport-run={run.id}>
            <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }}>
              <div className={s.col}>
                <div className={s.nm}>{loadLine(run, pt)}</div>
                <div className={s.sub} style={{ whiteSpace: "normal" }}>
                  {run.leg ? `${pt ? "Agora" : "Now"}: ${stopName(run.leg, pt)}` : ""} · {fmtMoney(run.pay)}
                  {run.own ? (pt ? " · seu veículo +15%" : " · your vehicle +15%") : ""}
                  {run.docks?.length
                    ? ` · ${pt ? "encostadas" : "docking"} ${run.docks.map((g) => dockLetter(g)).join(" ")}`
                    : ""}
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
      {!view.duty && !run && (
        <div className={s.sub} style={{ padding: 10, whiteSpace: "normal" }} data-transport-off="">
          {pt
            ? "Fora de serviço: o quadro abre quando você entra em serviço no guichê de um depósito."
            : "Off duty: the board opens when you go on duty at a depot's window."}
        </div>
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
                      {stopName(l.from, pt)} → {l.to.length ? stopName(l.to[l.to.length - 1], pt) : "?"}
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
                      {fmtMoney(l.pay)} · {l.xp} XP · {pt ? "sai do quadro em" : "off the board in"} {min(l.left)}
                    </span>
                    {open ? (
                      <>
                        {why(l) && (
                          <span className={s.sub} style={{ alignSelf: "center" }} data-take-why="">
                            {why(l)}
                          </span>
                        )}
                        <button
                          type="button"
                          className={s.get}
                          data-nav
                          disabled={!!why(l)}
                          title={why(l) || undefined}
                          onClick={() => w.send("transport:take", { id: l.id })}
                        >
                          {pt ? "Pegar" : "Take"}
                        </button>
                      </>
                    ) : (
                      <span className={s.sub}>
                        {pt ? `Precisa do nível ${KIND_RANK[l.kind]}` : `Needs rank ${KIND_RANK[l.kind]}`}
                      </span>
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
  // (plan 168 phase 16: the Fleet boss's call on the fleet)
  const fleet = useHud((h) => h.transport);
  const w = useWorld();
  const pt = lang() === "pt";
  const [to, setTo] = useState("");
  if (!w) return null;
  // (plan 151 phase 0: the server's own doors — features/transport.ts townDoors; hq/east/south refused there)
  const places = (w.G?.BUILDINGS ?? []).filter(
    (b) =>
      !b.key.startsWith("strike-") &&
      !b.key.startsWith("bus-") &&
      b.kind !== "shelter" &&
      b.kind !== "silo" &&
      b.key !== "hq" &&
      b.key !== "east" &&
      b.key !== "south",
  );
  return (
    <>
      {fleet?.duty && (fleet.rank ?? 0) >= EXPRESS.rank && (
        <>
          <div className={s.sec}>{pt ? "A frota" : "The fleet"}</div>
          <div className={cx(s.glass, s.list)}>
            <button
              type="button"
              className={s.row}
              data-transport-fleet=""
              onClick={() => w?.send("transport:fleet", {})}
            >
              {pt
                ? "Chamar a frota de volta — os veículos largados por aí, abastecidos"
                : "Call the fleet home — its vehicles left about, fuelled"}
            </button>
          </div>
        </>
      )}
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
                {placeName(b.key, b.name, pt)}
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
