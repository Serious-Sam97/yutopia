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

// (plan 147 F4a) The burner, in the phone's Jobs app for a hired criminal: what's hot on me (the fence cleans it at the
// chop shop, his cut kept), the contact's list of cars to order (rank 2 up: a kind and a colour, where it was seen, its
// pay; taken — its clock, the way to the car and to the chop shop, given up), where the contact and the fence are. The
// server sends the list when it changes for me; asked once when shown. (plan 153 phase 6) The burner's a black candybar
// in my hand while it's open (crime:burner); the contact's orders and tips come as his texts — a thread.

const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x, y, name } } }));

export function CrimeBurner() {
  const w = useWorld();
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
                ? `${FENCE_AT.name}, o receptador, lava no desmanche atrás da fazenda (fica com 10–35%, pelo quanto ainda está quente; compra relógios, celulares e joias). Preso, vira prova; caído, o saco fica no chão.`
                : `${FENCE_AT.name}, the fence, cleans it at the chop shop behind the farm (keeps 10–35%, by how hot it still is; he buys watches, phones and jewellery). Caught, it's evidence; down, the sack lies where you fell.`}
            </div>
          </div>
          <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
            {btn(pt ? "Ir ao receptador" : "Way to the fence", () => waypoint(FENCE_AT.x, FENCE_AT.y, FENCE_AT.name))}
          </div>
        </div>
      </div>
      <div className={cx(s.glass, s.list)} data-crime-orders style={{ padding: "8px 8px 10px" }}>
        <div className={s.sub} style={{ padding: "0 2px 6px", textAlign: "center" }}>
          {CONTACT_AT.name} · {pt ? "mensagens" : "texts"}
        </div>
        {board?.tips && (board.tips.till || board.tips.mark) && (
          <Bubble data="tips">
            {pt
              ? `${board.tips.till ? `O caixa mais gordo hoje: ${board.tips.till}.` : ""}${board.tips.mark ? ` ${board.tips.mark}${board.tips.markAt ? ` (${board.tips.markAt})` : ""} anda com a carteira cheia.` : ""}`
              : `${board.tips.till ? `Fattest till today: the ${board.tips.till}.` : ""}${board.tips.mark ? ` ${board.tips.mark}${board.tips.markAt ? ` (the ${board.tips.markAt})` : ""} carries a fat wallet.` : ""}`}
          </Bubble>
        )}
        {texts.map((t) => (
          <div key={`${t.topic}:${t.at}`} data-crime-text={t.topic}>
            <Bubble>
              <span style={t.topic === "warn" ? { color: "#e0705e" } : undefined}>{pt ? t.pt : t.en}</span>
            </Bubble>
            {t.way && (
              <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", margin: "2px 0 8px" }}>
                {btn(pt ? "Mostrar" : "Show", () => t.way && waypoint(t.way.x, t.way.y, t.way.name))}
              </div>
            )}
          </div>
        ))}
        {/* (asked at his table: he answers aloud, and it's kept here) */}
        <div className={s.atmBtns} style={{ width: "100%", flexWrap: "wrap", margin: "2px 0 8px" }} data-crime-nico>
          {NICO_TOPICS.map((k) => (
            <span key={k}>{btn(NICO_WORDS[k][L], () => w.send("crime:nico", { topic: k }), false, `nico-${k}`)}</span>
          ))}
        </div>
        {rank < opensAt ? (
          <Bubble>
            {pt
              ? `Carros só a partir do posto ${opensAt} (${JOBS.criminal.ranks[opensAt - 1]?.[1] ?? ""}). Prove primeiro.`
              : `Cars from rank ${opensAt} (${JOBS.criminal.ranks[opensAt - 1]?.[0] ?? ""}). Prove yourself first.`}
          </Bubble>
        ) : orders.length === 0 ? (
          <Bubble>
            {pt ? "Nada na lista agora. Volte mais tarde." : "Nothing on the list now. Check back later."}
          </Bubble>
        ) : (
          orders.map((o) => (
            <div key={o.id} data-crime-order={o.id}>
              <Bubble>
                {pt
                  ? `Preciso de ${orderName(o, true)}, ${orderWhere(o, true)}. Até ${fmtMoney(o.pay)}, pelo estado.`
                  : `Need a ${orderName(o, false)}, ${orderWhere(o, false)}. Up to ${fmtMoney(o.pay)}, by its condition.`}
                {o.mine && (
                  <div style={{ marginTop: 4, color: "#f3d27a" }}>
                    {pt ? "É seu" : "It's yours"} · {clock(o.until - now)} {pt ? "restantes" : "left"}
                  </div>
                )}
              </Bubble>
              <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", margin: "2px 0 8px" }}>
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
        <Bubble>
          {pt
            ? "Arrombe (a gazua), faça a ligação direta, leve ao pátio do desmanche sem estragos: paga pelo estado."
            : "Pick its lock, hotwire it, drive it into the chop shop's yard unhurt: it pays by its condition."}
        </Bubble>
      </div>
      <div className={s.sub} style={{ whiteSpace: "normal", margin: "6px 4px 10px" }}>
        {pt
          ? `${CONTACT_AT.name}, o contato, fica no andar de cima do Bar. Aponte uma arma pra alguém: mãos ao alto, E pega o dinheiro. No caixa de uma loja, o atendente enche a sacola.`
          : `${CONTACT_AT.name}, the contact, is upstairs in the Bar. Hold a gun on someone: hands up, E takes their cash. At a shop's till, the clerk fills the bag.`}
      </div>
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
