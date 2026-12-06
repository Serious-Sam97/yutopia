"use client";

import { fmtMoney, JOBS, rankOf } from "@yutopia/shared/jobs";
import { useEffect } from "react";
import { lang } from "@/lib/i18n";
import { contractLine, LOG_PILE, SAW, TIMBER_STACK, TOOL_RACK, YARD_PLANK } from "@/world/builder-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx } from "../ui";

// (plan 148) The builders' board, in the phone's Jobs app for a hired builder: the contracts up (a town house on
// Builders' Row, a demolition, a resident's posted job — its pay, its pieces done of them, who's on it: me, someone, the
// yard's crew), taken (one at a time, on duty), given up, shown on the map; my rank's reach (a resident's job from rank
// 2: the server says which it refuses). The server sends the board when it changes for me; asked once when shown.
// (plan 154) …in Portuguese too (the plot's and the client's names); a build's site pile; the yard's stack of bundles,
// and spare planks sold to the yard.

const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x: Math.round(x), y: Math.round(y), name } } }));

export function BuilderBoard() {
  const w = useWorld();
  const board = useHud((h) => h.builderBoard);
  const self = useHud((h) => h.builder);
  const stock = useHud((h) => h.builderStock);
  const job = useHud((h) => h.jobs.find((j) => j.job === "builder"));
  useEffect(() => {
    w?.send("builder:board", {});
  }, [w]);
  if (!w || !job?.hired) return null;
  const pt = lang() === "pt";
  const L = pt ? 1 : 0;
  const rank = board?.rank ?? rankOf(job.xp);
  const contracts = board?.contracts ?? [];
  const mineId = self?.contract?.id ?? "";
  const btn = (label: string, on: () => void, primary = false, data?: string) => (
    <button
      type="button"
      className={primary ? s.get : cx(s.get, s.later)}
      data-nav
      data-builder-btn={data}
      onClick={on}
    >
      {label}
    </button>
  );
  return (
    <>
      <div className={s.sec}>
        {JOBS.builder.name[L]} · {pt ? "o quadro de obras" : "the contracts board"}
      </div>
      <div className={cx(s.glass, s.list)} data-builder-board>
        {contracts.length === 0 ? (
          <div className={s.sub} style={{ padding: 10 }}>
            {pt ? "Nenhuma obra no quadro agora." : "No contracts on the board now."}
          </div>
        ) : (
          contracts.map((c) => {
            const mine = c.mine || c.id === mineId;
            const who = mine
              ? pt
                ? "sua"
                : "yours"
              : c.takenBy
                ? `${pt ? "com" : "taken by"} ${c.takenBy}${(c.hands ?? 1) > 1 ? ` +${(c.hands ?? 1) - 1}` : ""}`
                : c.crew
                  ? pt
                    ? "a equipe do pátio está nela"
                    : "the yard's crew is on it"
                  : pt
                    ? "livre"
                    : "free";
            const title = c.title[L] || c.lotName;
            return (
              <div
                key={c.id}
                className={s.row}
                style={{ cursor: "default", flexWrap: "wrap" }}
                data-builder-contract={c.id}
              >
                <div className={s.col}>
                  <div className={s.nm}>
                    {title} <small>· {fmtMoney(c.pay)}</small>
                  </div>
                  <div className={s.sub} style={{ whiteSpace: "normal" }}>
                    {contractLine(c, pt)} · {pt ? (c.lotPt ?? c.lotName) : c.lotName}
                    {c.forName ? ` · ${pt ? "para" : "for"} ${pt ? (c.forPt ?? c.forName) : c.forName}` : ""} · {who}
                    {c.need !== undefined
                      ? ` · ${pt ? "pilha" : "pile"} ${c.pile ?? 0}/${c.need} ${pt ? "tábuas" : "planks"}`
                      : ""}
                  </div>
                  <div className={s.rankBar}>
                    <i style={{ width: `${Math.round((c.done / Math.max(1, c.of)) * 100)}%` }} />
                  </div>
                </div>
                <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                  {btn(pt ? "Mostrar" : "Show", () => waypoint(c.x, c.y, title), false, "show")}
                  {mine &&
                    c.kind !== "demolish" &&
                    c.need !== undefined &&
                    (c.pile ?? 0) < c.need &&
                    btn(
                      pt ? "Pedir tábuas ao pátio" : "Order planks",
                      () => w.send("builder:order", {}),
                      false,
                      "order",
                    )}
                  {mine
                    ? btn(pt ? "Desistir" : "Give up", () => w.send("builder:drop", {}), false, "drop")
                    : !mineId && c.takenBy && job.onDuty && (c.hands ?? 1) < 4
                      ? btn(pt ? "Entrar na obra" : "Join", () => w.send("builder:take", { id: c.id }), false, "join")
                      : !mineId &&
                        !c.takenBy &&
                        (job.onDuty ? (
                          btn(pt ? "Pegar" : "Take", () => w.send("builder:take", { id: c.id }), true, "take")
                        ) : (
                          <span className={s.sub} style={{ alignSelf: "center" }}>
                            {pt ? "em serviço para pegar" : "on duty to take it"}
                          </span>
                        ))}
                </div>
              </div>
            );
          })
        )}
        <div className={s.sub} style={{ padding: "4px 10px 10px", whiteSpace: "normal" }}>
          {pt
            ? `Posto ${rank}. Pegue as ferramentas no pátio, martele cada peça quando ficar clara (as de baixo primeiro); numa demolição, a marreta.`
            : `Rank ${rank}. Take the tools at the yard, hammer each piece as it lights up (the ones under it first); a demolition, the sledge.`}
        </div>
      </div>
      <div className={cx(s.glass, s.list)} data-builder-yard>
        <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }}>
          <div className={s.col}>
            <div className={s.sub} style={{ whiteSpace: "normal" }}>
              {pt
                ? `Derrube com o machado (a boca, depois o corte de trás), desgalhe e trace o tronco deitado, leve as toras à serra e passe-as na alavanca: as tábuas saem em feixes na saída da serra. As obras esperam feixes na pilha (no ombro ou numa caminhonete). O pátio compra feixes (§${YARD_PLANK} a tábua) e toras: é o estoque dele.`
                : `Fell with the axe (the face, then the back cut), limb and buck the lying trunk, take the logs to the saw and feed them through on the lever: the planks come off in bundles on the outfeed. Sites want bundles on their pile (on your shoulder or in a pickup). The yard buys bundles (§${YARD_PLANK} a plank) and logs: that's its stock.`}
            </div>
            {stock && (
              <div
                className={s.sub}
                data-builder-stock={`${stock.logs}/${stock.planks}/${stock.bricks}/${stock.glass}`}
              >
                {pt
                  ? `Estoque do pátio: ${stock.logs} toras · ${stock.planks} tábuas · ${stock.bricks} tijolos · ${stock.glass} vidros`
                  : `Yard stock: ${stock.logs} logs · ${stock.planks} planks · ${stock.bricks} bricks · ${stock.glass} glass`}
              </div>
            )}
          </div>
          <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
            {btn(pt ? "A serra" : "The saw", () => waypoint(SAW.x, SAW.y, pt ? "A serra" : "The saw"))}
            {btn(pt ? "As ferramentas" : "The tools", () =>
              waypoint(TOOL_RACK.x, TOOL_RACK.y, pt ? "As ferramentas" : "The tools"),
            )}
            {btn(pt ? "As toras" : "The logs", () => waypoint(LOG_PILE.x, LOG_PILE.y, pt ? "As toras" : "The logs"))}
            {btn(pt ? "Os feixes" : "The bundles", () =>
              waypoint(TIMBER_STACK.x, TIMBER_STACK.y, pt ? "Pilha de madeira" : "Timber stack"),
            )}
            {job.onDuty &&
              btn(pt ? "Vender ao pátio" : "Sell to the yard", () => w.send("builder:sell", {}), false, "sell")}
          </div>
        </div>
      </div>
    </>
  );
}
