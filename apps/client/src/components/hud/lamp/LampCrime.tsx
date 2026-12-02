"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { BAG_REACH, bagShare, FENCE_AT, orderName } from "@/world/crime-math";
import { clock, lawBits } from "@/world/law-math";
import { useHud } from "@/world/store";
import { useWorld } from "../ctx";

// (plan 147) The criminal's work on the lamp HUD: the cards in the top middle with the law's — someone with a gun on me
// (H: hands up), the robbery's bag (GTA's: the § in it, the till's left, stay close) —; what's hot under the money (red,
// till the fence cleans it); my order's card top left (Transport's errand's look: the car, its clock, where to); and the
// hotwire's ring at the wheel.

/** the cards in the law's column, top middle (LampLaw draws them there) */
export function CrimeCards() {
  const aimed = useHud((s) => s.crimeAimed);
  const bag = useHud((s) => s.crime?.bag ?? null);
  const w = useWorld();
  const [far, setFar] = useState(0);
  const [, tick] = useState(0);
  // (how far I am from the till, a few times a second: "stay close" turns red as I go)
  useEffect(() => {
    if (!bag || !w) return;
    const id = setInterval(() => setFar(Math.hypot(w.me.x - bag.x, w.me.y - bag.y)), 200);
    return () => clearInterval(id);
  }, [bag, w]);
  // (my hands up already: the card's said its piece)
  useEffect(() => {
    if (!aimed) return;
    const id = setInterval(() => tick((n) => n + 1), 400);
    return () => clearInterval(id);
  }, [aimed]);
  const pt = lang() === "pt";
  const me = w?.room?.state.players.get(w.room.sessionId);
  const handsUp = !!me && lawBits(me.law ?? 0).hands;
  return (
    <>
      {aimed && !handsUp && Date.now() < aimed.until && (
        <div className="l-feed warn l-law-card" data-crime-aimed={aimed.sid}>
          <span>
            <b>{aimed.by}</b> {pt ? "está com uma arma apontada pra você" : "has a gun on you"}
          </span>
          <span>
            <span className="l-key sm">H</span> {pt ? "mãos ao alto" : "hands up"}
          </span>
        </div>
      )}
      {bag && (
        <div className="l-feed gold l-law-card l-crime-bag" data-crime-bag={bag.n}>
          <span className="l-cap">{pt ? "A sacola" : "The bag"}</span>
          <span className="l-law-clock">{fmtMoney(bag.n)}</span>
          <span className="l-errand-bar" style={{ width: 120 }}>
            <i style={{ width: `${Math.round(bagShare(bag) * 100)}%`, background: "#8fd28a" }} />
          </span>
          <span className="l-crime-left">
            {pt ? "no caixa" : "in the till"} {fmtMoney(bag.left)}
          </span>
          <span className={far > BAG_REACH * 0.7 ? "l-crime-far" : "l-crime-near"}>
            {far > BAG_REACH * 0.7
              ? pt
                ? "Volte! Fique perto"
                : "Get back! Stay close"
              : pt
                ? "fique perto"
                : "stay close"}
          </span>
        </div>
      )}
    </>
  );
}

/** what's hot on me: under the money, red, till the fence cleans it */
export function HotCash() {
  const hot = useHud((s) => s.crime?.hot ?? 0);
  if (hot <= 0) return null;
  const pt = lang() === "pt";
  return (
    <div
      className="l-crime-hot"
      data-lamp-hot={hot}
      title={pt ? `${FENCE_AT.name} lava no desmanche` : `${FENCE_AT.name} cleans it at the chop shop`}
    >
      {fmtMoney(hot)} <small>{pt ? "quente" : "hot"}</small>
    </div>
  );
}

/** my order's card (top left) and the hotwire's ring (the middle) */
export function LampCrime() {
  const order = useHud((s) => s.crime?.order ?? "");
  const board = useHud((s) => s.crimeBoard);
  const wire = useHud((s) => s.crimeWire);
  const errand = useHud((s) => !!s.transport?.run);
  const w = useWorld();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!order) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [order]);
  const pt = lang() === "pt";
  const o = order ? board?.orders.find((q) => q.id === order) : undefined;
  // (at its wheel: on to the chop shop)
  let driving = false;
  const room = w?.room;
  if (o && room)
    room.state.vehicles.forEach((v) => {
      if (String(v.obj ?? "") === o.obj && String(v.seats ?? "").split("|")[0] === room.sessionId) driving = true;
    });
  const left = o ? o.until - Date.now() : 0;
  return (
    <>
      {o && (
        <div
          className="absolute l-glow l-errand"
          style={{ left: 36, top: errand ? 250 : 30, width: 340 }}
          data-lamp-crime-order={o.id}
        >
          <div className="l-cap">{pt ? "Encomenda · o contato" : "To order · the contact"}</div>
          <div className="l-errand-line">{orderName(o, pt)}</div>
          <div className="l-errand-what">
            {driving
              ? pt
                ? "Leve ao desmanche, sem um arranhão"
                : "To the chop shop, not a scratch on it"
              : pt
                ? `Ache o carro · ${o.where}`
                : `Find the car · ${o.where}`}
          </div>
          <div className="l-errand-row">
            <span className={left < 60_000 ? "late" : left < 180_000 ? "soon" : ""} data-crime-clock="">
              {clock(left)}
            </span>
            <span className="l-errand-dmg" style={{ color: "#8fd28a" }}>
              {pt ? "até" : "up to"} {fmtMoney(o.pay)}
            </span>
          </div>
        </div>
      )}
      {wire !== null && (
        <div className="absolute l-crime-wire" data-crime-wire={wire}>
          <svg viewBox="0 0 64 64" width="64" height="64">
            <title>{pt ? "Ligação direta" : "Hotwire"}</title>
            <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="6" />
            <circle
              cx="32"
              cy="32"
              r="26"
              fill="none"
              stroke="#f3d27a"
              strokeWidth="6"
              strokeDasharray={`${(wire * 163.4).toFixed(1)} 163.4`}
              transform="rotate(-90 32 32)"
            />
          </svg>
          <span>
            <span className="l-key sm">F</span> {pt ? "segure: ligação direta" : "hold: hotwire"}
          </span>
        </div>
      )}
    </>
  );
}
