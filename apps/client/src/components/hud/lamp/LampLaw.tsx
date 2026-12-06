"use client";

import { REPORT_MS, STAR_BLINK_MS, STOP_FACTS, STRIKES_A_DAY, TASER } from "@yutopia/shared/law";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { clock, crimeName, pick } from "@/world/law-math";
import { useHud } from "@/world/store";
import { useWorld } from "../ctx";
import { CrimeCards } from "./LampCrime";

// (plan 146) The law on the lamp HUD: GTA's stars under the clock (flashing while I'm being lost), and the cards in the
// top middle — a crime I saw (R reports it), my cuffing's progress, the cell's clock — the taser's darts by what's in
// hand and its crosshair while aimed.

/** the five stars under the clock, lit as many as I have; none: nothing */
export function LawStars() {
  const stars = useHud((s) => s.law?.stars ?? 0);
  const flash = useHud((s) => !!s.law?.flash);
  // (plan 169 phase 2: they fall one at a time — the one going blinks its last ten seconds; unseen, said so, and
  // whether they still know what I look like)
  const seen = useHud((s) => !!s.law?.seen);
  const starIn = useHud((s) => s.law?.starIn ?? 0);
  const at = useHud((s) => s.lawAt ?? 0);
  const known = useHud((s) => s.law?.known ?? true);
  // (plan 170 phase 12: wanted as a description — my face was covered — or by my name)
  const anon = useHud((s) => !!s.law?.anon);
  // (phase 19: a criminal told which it is — an unknown suspect's stars, or their name on the card)
  const crook = useHud((s) => s.jobs.some((j) => j.job === "criminal"));
  const [, tick] = useState(0);
  useEffect(() => {
    if (!stars || seen || !starIn) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [stars, seen, starIn]);
  if (!stars) return null;
  const left = starIn ? Math.max(0, starIn - (performance.now() - at)) : 0;
  const going = !seen && starIn > 0 && left <= STAR_BLINK_MS;
  const P = lang() === "pt";
  return (
    <div className={`l-law-stars${flash && !going ? " flash" : ""}`} data-lamp-stars={stars}>
      {[0, 1, 2, 3, 4].map((i) => (
        <b key={i} className={i < stars ? (going && i === stars - 1 ? "going" : "") : "o"}>
          ★
        </b>
      ))}
      <i
        className={seen ? "seen" : ""}
        data-lamp-sight={seen ? "seen" : known ? "lost" : "unknown"}
        data-lamp-anon={anon ? 1 : 0}
      >
        {seen
          ? P
            ? "À VISTA"
            : "IN SIGHT"
          : known
            ? P
              ? "SEM CONTATO VISUAL"
              : "LOST VISUAL"
            : P
              ? "NÃO TE RECONHECEM"
              : "THEY DON'T KNOW YOU"}
        {anon ? (P ? " · SEM NOME" : " · NO NAME") : crook ? (P ? " · TÊM SEU NOME" : " · THEY HAVE YOUR NAME") : ""}
      </i>
    </div>
  );
}

/** (plan 152) the cards' words for what I'm doing to someone: the cuffs, a drag out of a car, the booking */
const DOING: Record<"cuff" | "drag" | "book" | "search", [string, string]> = {
  cuff: ["Cuffing", "Algemando"],
  drag: ["Pulling out", "Tirando do carro"],
  book: ["Booking", "Fichando"],
  search: ["Searching", "Revistando"],
};

export function LampLaw() {
  const saw = useHud((s) => s.lawSaw);
  const jail = useHud((s) => s.law?.jail ?? 0);
  // (plan 152 phase 0: H to give up while wanted — at the wheel only once stopped, as the server allows; the badge's
  // strikes and suspension on duty)
  const stars = useHud((s) => s.law?.stars ?? 0);
  const hands = useHud((s) => !!s.law?.hands);
  const bound = useHud((s) => !!s.law?.cuffed || !!s.law?.led || (s.law?.jail ?? 0) > 0);
  const kneel = useHud((s) => !!s.law?.kneel);
  const strikes = useHud((s) => s.law?.strikes ?? 0);
  const fired = useHud((s) => s.law?.fired ?? 0);
  const onDuty = useHud((s) => s.jobs.some((j) => j.job === "police" && j.onDuty));
  const cuffing = useHud((s) => s.lawCuffing);
  const call = useHud((s) => s.lawCall);
  const win = useHud((s) => s.lawWindow);
  const stop = useHud((s) => s.lawStop);
  const taser = useHud((s) => s.held?.kind === "taser");
  const darts = useHud((s) => s.law?.darts ?? 0);
  const w = useWorld();
  const [, tick] = useState(0);
  const [aim, setAim] = useState(false);
  // (the clocks: a cuffing's bar, the cell's seconds, the card's time)
  const ticking = !!saw || jail > 0 || !!cuffing || fired > 0 || !!win;
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => tick((n) => n + 1), cuffing ? 80 : 500);
    return () => clearInterval(id);
  }, [ticking, cuffing]);
  // (the crosshair: the walker's aim, read a few times a second while the taser's in hand)
  useEffect(() => {
    if (!taser || !w) {
      setAim(false);
      return;
    }
    const id = setInterval(() => setAim(!!w.walker?.aiming), 80);
    return () => clearInterval(id);
  }, [taser, w]);
  const pt = lang() === "pt";
  const now = Date.now();
  // the cell: the server's clock, near enough ours (the server sends `jail` as its Date.now())
  const cellLeft = jail > 0 ? jail - now : 0;
  return (
    <>
      <div className="absolute l-law-cards" data-lamp-law="">
        {/* (plan 147) a gun on me, the robbery's bag */}
        <CrimeCards />
        {cellLeft > 0 && (
          <div className="l-feed warn l-law-card" data-law-cell="">
            <span className="l-cap">{pt ? "Na cela" : "In the cell"}</span>
            <span className="l-law-clock">{clock(cellLeft)}</span>
          </div>
        )}
        {/* (plan 169 phase 7) my traffic stop: who, the plate, what the terminal said */}
        {onDuty && stop && (
          <div
            className={`l-feed ${stop.fact && stop.fact !== "clean" ? "warn" : "info"} l-law-card`}
            data-law-stop={stop.state}
          >
            <span className="l-cap">
              {pt ? "Abordagem" : "Traffic stop"} · {stop.plate}
            </span>
            <span>
              {stop.name} ·{" "}
              {stop.state === "pulled"
                ? pt
                  ? "encostando…"
                  : "pulling over…"
                : stop.state === "stopped"
                  ? pt
                    ? "parado: vá à janela"
                    : "stopped: go to the window"
                  : STOP_FACTS[stop.fact ?? "clean"].line[pt ? 1 : 0]}
            </span>
          </div>
        )}
        {/* (plan 169 phase 5) a window: struggle (mine to break), or hold (mine to keep) */}
        {win && performance.now() < win.until && (
          <div className="l-feed warn l-law-card" data-law-window={win.officer ? "hold" : "struggle"}>
            <span>
              <span className="l-key sm">Space</span>{" "}
              {win.officer
                ? pt
                  ? "segure firme!"
                  : "hold them!"
                : win.what === "cuff"
                  ? pt
                    ? "×2: escapar das algemas"
                    : "×2: break out of the cuffs"
                  : pt
                    ? "×2: soltar-se"
                    : "×2: tear loose"}
            </span>
          </div>
        )}
        {/* (plan 169 phase 3) the call I took: what, where, how it stands */}
        {onDuty && call && (
          <div className="l-feed info l-law-card" data-law-call={call.state ?? "open"}>
            <span className="l-cap">
              P{call.priority ?? 1} · {crimeName(call.kind, pt)}
            </span>
            <span>
              {pick(call.where, pt)} ·{" "}
              {call.state === "scene" ? (pt ? "no local" : "on scene") : pt ? "a caminho" : "en route"}
            </span>
          </div>
        )}
        {stars > 0 && !hands && !bound && (
          <div className="l-feed warn l-law-card" data-law-surrender="">
            <span>
              <span className="l-key sm">H</span> {pt ? "render-se (mãos ao alto)" : "surrender (hands up)"}
            </span>
          </div>
        )}
        {hands && !bound && (
          <div className="l-feed warn l-law-card" data-law-hands={kneel ? "kneel" : "up"}>
            <span>
              {kneel
                ? pt
                  ? "De joelhos, mãos na cabeça"
                  : "On your knees, hands on your head"
                : pt
                  ? "Mãos ao alto"
                  : "Hands up"}
            </span>
          </div>
        )}
        {(onDuty || fired > now) && (strikes > 0 || fired > now) && (
          <div className="l-feed l-law-card" data-law-badge={strikes}>
            <span className="l-cap">{pt ? "Distintivo" : "Badge"}</span>
            {fired > now ? (
              <span>
                {pt ? "Suspenso" : "Suspended"} <span className="l-law-clock">{clock(fired - now)}</span>
              </span>
            ) : (
              <span>
                {pt ? "Advertências" : "Strikes"} {strikes}/{STRIKES_A_DAY}
              </span>
            )}
          </div>
        )}
        {cuffing && (
          <div className="l-feed gold l-law-card" data-law-cuffing={cuffing.what ?? "cuff"}>
            <span>
              {DOING[cuffing.what ?? "cuff"][pt ? 1 : 0]} {cuffing.name}
            </span>
            <span className="l-errand-bar">
              <i
                style={{
                  width: `${Math.round(Math.min(1, (performance.now() - cuffing.at) / (cuffing.until - cuffing.at)) * 100)}%`,
                  background: "#f3d27a",
                }}
              />
            </span>
          </div>
        )}
        {saw && now < saw.until && (
          <div className="l-feed warn l-law-card" data-law-saw="">
            <span>
              {pt ? "Você viu" : "You saw"}: <b>{crimeName(saw.kind, pt)}</b> — {saw.name}
            </span>
            <span>
              <span className="l-key sm">R</span> {pt ? "denunciar" : "report"}
            </span>
            <span className="l-errand-bar">
              <i
                style={{
                  width: `${Math.round(Math.max(0, Math.min(1, (saw.until - now) / REPORT_MS)) * 100)}%`,
                  background: "var(--l-red)",
                }}
              />
            </span>
          </div>
        )}
      </div>
      {taser && (
        <div className="absolute l-glow l-law-darts" data-law-darts={darts}>
          <span className="l-cap">{pt ? "arma de choque" : "taser"}</span>
          {Array.from({ length: TASER.darts }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: cartridges are only a count
            <b key={i} className={i < darts ? "" : "o"} />
          ))}
          {darts < TASER.darts && <span className="l-key sm">R</span>}
        </div>
      )}
      {taser && aim && <div className="l-law-aim" data-law-aim="" />}
    </>
  );
}
