"use client";

import { fmtMoney, JOBS, rankOf } from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { CHOP_YARD, CONTACT_AT, FENCE_AT, FENCE_CUT, orderName } from "@/world/crime-math";
import { clock } from "@/world/law-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx } from "../ui";

// (plan 147 F4a) The burner, in the phone's Jobs app for a hired criminal: what's hot on me (the fence cleans it at the
// chop shop, his cut kept), the contact's list of cars to order (rank 2 up: a kind and a colour, where it was seen, its
// pay; taken — its clock, the way to the car and to the chop shop, given up), where the contact and the fence are. The
// server sends the list when it changes for me; asked once when shown.

const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x, y, name } } }));

export function CrimeBurner() {
  const w = useWorld();
  const board = useHud((h) => h.crimeBoard);
  const self = useHud((h) => h.crime);
  const job = useHud((h) => h.jobs.find((j) => j.job === "criminal"));
  const [, tick] = useState(0);
  useEffect(() => {
    w?.send("crime:board", {});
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
  const btn = (label: string, on: () => void, primary = false, data?: string) => (
    <button type="button" className={primary ? s.get : cx(s.get, s.later)} data-nav data-burner={data} onClick={on}>
      {label}
    </button>
  );
  return (
    <>
      <div className={s.sec}>
        {JOBS.criminal.name[L]} · {pt ? "o descartável" : "the burner"}
      </div>
      <div className={cx(s.glass, s.list)} data-crime-burner>
        <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-crime-hot={hot}>
          <div className={s.col}>
            <div className={s.nm}>
              {pt ? "Dinheiro quente" : "Hot cash"}{" "}
              <small style={{ color: hot > 0 ? "#e0705e" : undefined }}>{fmtMoney(hot)}</small>
            </div>
            <div className={s.sub} style={{ whiteSpace: "normal" }}>
              {pt
                ? `${FENCE_AT.name}, o receptador, lava no desmanche atrás da fazenda (fica com ${Math.round(FENCE_CUT * 100)}%). Preso ou caído, você perde.`
                : `${FENCE_AT.name}, the fence, cleans it at the chop shop behind the farm (keeps ${Math.round(FENCE_CUT * 100)}%). Caught or down, it's gone.`}
            </div>
          </div>
          <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
            {btn(pt ? "Ir ao receptador" : "Way to the fence", () => waypoint(FENCE_AT.x, FENCE_AT.y, FENCE_AT.name))}
          </div>
        </div>
      </div>
      <div className={cx(s.glass, s.list)} data-crime-orders>
        <div className={s.sub} style={{ padding: "8px 10px 0" }}>
          {pt ? "Carros sob encomenda" : "Cars to order"}
        </div>
        {rank < opensAt ? (
          <div className={s.sub} style={{ padding: 10, whiteSpace: "normal" }}>
            {pt
              ? `O contato só passa carros a partir do posto ${opensAt} (${JOBS.criminal.ranks[opensAt - 1]?.[1] ?? ""}).`
              : `The contact hands out cars from rank ${opensAt} (${JOBS.criminal.ranks[opensAt - 1]?.[0] ?? ""}).`}
          </div>
        ) : orders.length === 0 ? (
          <div className={s.sub} style={{ padding: 10 }}>
            {pt ? "Nada na lista agora." : "Nothing on the list now."}
          </div>
        ) : (
          orders.map((o) => (
            <div key={o.id} className={s.row} style={{ cursor: "default", flexWrap: "wrap" }} data-crime-order={o.id}>
              <div className={s.col}>
                <div className={s.nm}>
                  {orderName(o, pt)}{" "}
                  <small>
                    · {pt ? "até" : "up to"} {fmtMoney(o.pay)}
                  </small>
                </div>
                <div className={s.sub} style={{ whiteSpace: "normal" }}>
                  {o.where}
                  {o.mine ? ` · ${pt ? "seu" : "yours"} · ${clock(o.until - now)} ${pt ? "restantes" : "left"}` : ""}
                </div>
              </div>
              <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                {o.mine ? (
                  <>
                    {btn(pt ? "O carro" : "The car", () => waypoint(o.x, o.y, orderName(o, pt)))}
                    {btn(pt ? "Desmanche" : "Chop shop", () =>
                      waypoint(CHOP_YARD.x, CHOP_YARD.y, pt ? "Desmanche" : "Chop shop"),
                    )}
                    {btn(pt ? "Desistir" : "Give up", () => w.send("crime:drop", {}), false, "drop")}
                  </>
                ) : (
                  <>
                    {btn(pt ? "Mostrar" : "Show", () => waypoint(o.x, o.y, orderName(o, pt)))}
                    {!self?.order &&
                      (job.onDuty ? (
                        btn(pt ? "Pegar" : "Take", () => w.send("crime:order", { id: o.id }), true, "take")
                      ) : (
                        <span className={s.sub} style={{ alignSelf: "center" }}>
                          {pt ? "em serviço para pegar" : "on duty to take it"}
                        </span>
                      ))}
                  </>
                )}
              </div>
            </div>
          ))
        )}
        <div className={s.sub} style={{ padding: "4px 10px 10px", whiteSpace: "normal" }}>
          {pt
            ? "Arrombe (a gazua), faça a ligação direta, leve ao pátio do desmanche sem estragos: paga pelo estado."
            : "Pick its lock, hotwire it, drive it into the chop shop's yard unhurt: it pays by its condition."}
        </div>
      </div>
      <div className={s.sub} style={{ whiteSpace: "normal", margin: "6px 4px 10px" }}>
        {pt
          ? `${CONTACT_AT.name}, o contato, fica no andar de cima do Bar. Aponte uma arma pra alguém: mãos ao alto, E pega o dinheiro. No caixa de uma loja, o atendente enche a sacola.`
          : `${CONTACT_AT.name}, the contact, is upstairs in the Bar. Hold a gun on someone: hands up, E takes their cash. At a shop's till, the clerk fills the bag.`}
      </div>
    </>
  );
}
