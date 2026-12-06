"use client";

import { fmtMoney, JOBS, rankOf } from "@yutopia/shared/jobs";
import { useEffect } from "react";
import { lang } from "@/lib/i18n";
import { contractLine, LOG_PILE, SAW, TIMBER_STACK, TOOL_RACK, YARD_PLANK } from "@/world/builder-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx } from "../ui";
import { type BoardPart, useJt } from "./job-words";

// (plan 148) The builders' board — Works, the job's app (plan 173 phase 8: the contracts its main screen, the yard a
// level down, More), for a hired builder: the contracts up (a town house on
// Builders' Row, a demolition, a resident's posted job — its pay, its pieces done of them, who's on it: me, someone, the
// yard's crew), taken (one at a time, on duty), given up, shown on the map; my rank's reach (a resident's job from rank
// 2: the server says which it refuses). The server sends the board when it changes for me; asked once when shown.
// (plan 154) …in Portuguese too (the plot's and the client's names); a build's site pile; the yard's stack of bundles,
// and spare planks sold to the yard.

const waypoint = (x: number, y: number, name: string) =>
  hud.set((h) => ({ lamp: { ...h.lamp, waypoint: { x: Math.round(x), y: Math.round(y), name } } }));

export function BuilderBoard({ part = "all" }: { part?: BoardPart }) {
  const w = useWorld();
  const jt = useJt();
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
  const at = (k: "jwSaw" | "jwTools" | "jwLogs" | "jwTimber", x: number, y: number) => waypoint(x, y, jt(k));
  return (
    <>
      <div className={s.sec}>{part === "more" ? jt("jwYard") : jt("jwBoard", { job: JOBS.builder.name[L] })}</div>
      {part !== "more" && (
        <div className={cx(s.glass, s.list)} data-builder-board>
          {contracts.length === 0 ? (
            <div className={s.sub} style={{ padding: 10 }}>
              {jt("jwNone")}
            </div>
          ) : (
            contracts.map((c) => {
              const mine = c.mine || c.id === mineId;
              const who = mine
                ? jt("jwYours")
                : c.takenBy
                  ? `${jt("jwTakenBy", { who: c.takenBy })}${(c.hands ?? 1) > 1 ? ` +${(c.hands ?? 1) - 1}` : ""}`
                  : c.crew
                    ? jt("jwCrew")
                    : jt("jwFree");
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
                      {c.forName ? ` · ${jt("jwFor", { who: pt ? (c.forPt ?? c.forName) : c.forName })}` : ""} · {who}
                      {c.need !== undefined ? ` · ${jt("jwPile", { n: c.pile ?? 0, of: c.need })}` : ""}
                    </div>
                    <div className={s.rankBar}>
                      <i style={{ width: `${Math.round((c.done / Math.max(1, c.of)) * 100)}%` }} />
                    </div>
                  </div>
                  <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
                    {btn(jt("jaShow"), () => waypoint(c.x, c.y, title), false, "show")}
                    {mine &&
                      c.kind !== "demolish" &&
                      c.need !== undefined &&
                      (c.pile ?? 0) < c.need &&
                      btn(jt("jwPlanks"), () => w.send("builder:order", {}), false, "order")}
                    {mine
                      ? btn(jt("jaGiveUp"), () => w.send("builder:drop", {}), false, "drop")
                      : !mineId && c.takenBy && job.onDuty && (c.hands ?? 1) < 4
                        ? btn(jt("jwJoin"), () => w.send("builder:take", { id: c.id }), false, "join")
                        : !mineId &&
                          !c.takenBy &&
                          (job.onDuty ? (
                            btn(jt("jaTake"), () => w.send("builder:take", { id: c.id }), true, "take")
                          ) : (
                            <span className={s.sub} style={{ alignSelf: "center" }}>
                              {jt("jaOnDutyToTake")}
                            </span>
                          ))}
                  </div>
                </div>
              );
            })
          )}
          <div className={s.sub} style={{ padding: "4px 10px 10px", whiteSpace: "normal" }}>
            {jt("jwHow", { n: rank })}
          </div>
        </div>
      )}
      {part !== "main" && (
        <div className={cx(s.glass, s.list)} data-builder-yard>
          <div className={s.row} style={{ cursor: "default", flexWrap: "wrap" }}>
            <div className={s.col}>
              <div className={s.sub} style={{ whiteSpace: "normal" }}>
                {jt("jwYardHow", { p: YARD_PLANK })}
              </div>
              {stock && (
                <div
                  className={s.sub}
                  data-builder-stock={`${stock.logs}/${stock.planks}/${stock.bricks}/${stock.glass}`}
                >
                  {jt("jwStock", { logs: stock.logs, planks: stock.planks, bricks: stock.bricks, glass: stock.glass })}
                </div>
              )}
            </div>
            <div className={s.atmBtns} style={{ width: "100%", justifyContent: "flex-end", marginTop: 6 }}>
              {btn(jt("jwSaw"), () => at("jwSaw", SAW.x, SAW.y))}
              {btn(jt("jwTools"), () => at("jwTools", TOOL_RACK.x, TOOL_RACK.y))}
              {btn(jt("jwLogs"), () => at("jwLogs", LOG_PILE.x, LOG_PILE.y))}
              {btn(jt("jwBundles"), () => at("jwTimber", TIMBER_STACK.x, TIMBER_STACK.y))}
              {job.onDuty && btn(jt("jwSell"), () => w.send("builder:sell", {}), false, "sell")}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
