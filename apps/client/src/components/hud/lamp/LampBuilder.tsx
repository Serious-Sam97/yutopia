"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { contractLine, MILL_BIND, MILL_PASSES } from "@/world/builder-math";
import { useHud } from "@/world/store";

// (plan 148) The builder's work on the lamp HUD: my contract's card top left (Transport's errand's look: the plot, the
// pieces done of them, the pay), and one bar low in the middle while there's work under way — the axe's swings at a
// tree (of those it takes), the saw running, the hammer's act on a piece (mine at my contract, or build mode's placing
// when building costs: hud.buildHammer).
// (plan 154) The card says the site's pile (planks on it of those its pieces want); the hammer's bar is its nails (a
// blow each, the left button held); the saw's bar its run (each log), in Portuguese too.

const LEAN = {
  away: ["leans away from you", "pende pra longe de você"],
  toward: ["leans toward you!", "pende pra cima de você!"],
  left: ["leans left", "pende pra esquerda"],
  right: ["leans right", "pende pra direita"],
} as const;

export function LampBuilder() {
  const self = useHud((s) => s.builder);
  const buildHammer = useHud((s) => s.buildHammer);
  const errand = useHud((s) => !!s.transport?.run);
  const order = useHud((s) => !!s.crime?.order);
  // (plan 171 phase 1) the axe drawn back: its meter — let go at the top for the hardest blow
  const draw = useHud((s) => s.builderDraw);
  // (phase 2) the plumb line: which way it leans from where I look
  const lean = useHud((s) => s.builderLean);
  const [, tick] = useState(0);
  // (when the hammer's act began: the server says only till when)
  const busy = !!self && (!!self.mill || !!self.hammer);
  useEffect(() => {
    if (!busy && !buildHammer) return;
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [busy, buildHammer]);
  const pt = lang() === "pt";
  const now = Date.now();
  const c = self?.contract ?? null;
  let bar: { label: string; k: number; red?: number } | null = null;
  if (draw > 0) bar = { label: pt ? "Machado puxado — solte para golpear" : "Axe drawn — let go to strike", k: draw };
  else if (self?.chop && self.chop.of > 0)
    bar = {
      // (plan 171 phase 1: how far through, how the last blow landed, whether the cuts set its line)
      label: `${pt ? "Cortando" : "Chopping"} · ${Math.round((self.chop.k ?? self.chop.hits / self.chop.of) * 100)}%${
        self.chop.last
          ? ` · ${
              self.chop.last === "glance"
                ? pt
                  ? "de raspão"
                  : "glanced"
                : self.chop.rhythm
                  ? pt
                    ? "no ritmo!"
                    : "in time!"
                  : self.chop.last === "back"
                    ? pt
                      ? "corte de trás"
                      : "back cut"
                    : pt
                      ? "na boca"
                      : "in the notch"
            }`
          : ""
      }${self.chop.set ? (pt ? " · linha marcada" : " · line set") : lean ? ` · ${LEAN[lean][pt ? 1 : 0]}` : ""}`,
      k: self.chop.k ?? self.chop.hits / self.chop.of,
    };
  else if (self?.mill) {
    // (plan 171 phase 5: the saw by hand — the feed's gauge, its red end where the blade binds)
    const m = self.mill;
    bar = {
      label: m.bound
        ? pt
          ? "Travou — limpando a lâmina…"
          : "Bound — clearing the blade…"
        : `${pt ? "Serra" : "Saw"} · ${pt ? "passada" : "pass"} ${m.pass + 1}/${MILL_PASSES} · ${m.planks} ${
            pt ? "tábuas" : "planks"
          }${m.logs > 1 ? ` · +${m.logs - 1} ${pt ? "toras" : "logs"}` : ""} · ${pt ? "segure o botão: avanço" : "hold the button: feed"}`,
      k: m.rate,
      red: MILL_BIND,
    };
  } else if (self?.hammer && (self.hammer.of ?? 0) > 0) {
    const { nails = 0, of = 1, what, stage = 0, stages = 1, last, bent = 0 } = self.hammer;
    // (plan 171 phases 7–9: the stage it's at, how my last blow landed, the nails bent so far)
    const how =
      last === "beat"
        ? pt
          ? " · no ritmo!"
          : " · on the beat!"
        : last === "rushed"
          ? pt
            ? " · entortou — cedo demais"
            : " · bent — too soon"
          : "";
    bar = {
      label: `${what ? `${what[pt ? 1 : 0]} (${stage + 1}/${stages}) · ` : ""}${nails}/${of} ${pt ? "pregos" : "nails"}${how}${
        bent ? ` · ${bent} ${pt ? "tortos" : "bent"}` : ""
      }`,
      k: nails / of,
    };
  } else if (buildHammer && buildHammer.until > now)
    bar = {
      label: pt ? "Martelando" : "Hammering",
      k: (now - buildHammer.at) / Math.max(1, buildHammer.until - buildHammer.at),
    };
  const top = 30 + (errand ? 220 : 0) + (order ? 220 : 0);
  return (
    <>
      {c && (
        <div className="absolute l-glow l-errand" style={{ left: 36, top, width: 340 }} data-lamp-builder={c.id}>
          <div className="l-cap">{pt ? "Obra · o mestre de obras" : "Contract · the foreman"}</div>
          <div className="l-errand-line">{c.title[pt ? 1 : 0] || c.lotName}</div>
          <div className="l-errand-what">
            {pt ? (c.lotPt ?? c.lotName) : c.lotName}
            {c.forName ? ` · ${pt ? "para" : "for"} ${pt ? (c.forPt ?? c.forName) : c.forName}` : ""}
          </div>
          {c.need !== undefined && (
            <div className="l-errand-what" data-builder-pile={`${c.pile ?? 0}/${c.need}`}>
              {pt
                ? `Pilha da obra: ${c.pile ?? 0} tábuas · faltam ${Math.max(0, c.need - (c.pile ?? 0))}`
                : `Site pile: ${c.pile ?? 0} planks · ${Math.max(0, c.need - (c.pile ?? 0))} wanted`}
            </div>
          )}
          {(c.rubble ?? 0) > 0 && (
            <div className="l-errand-what" data-builder-rubble={c.rubble}>
              {pt
                ? `Entulho no lote: ${c.rubble} — tire antes de fechar`
                : `Rubble on the plot: ${c.rubble} — clear it to close`}
            </div>
          )}
          <div className="l-errand-row">
            <span data-builder-done={`${c.done}/${c.of}`}>{contractLine(c, pt)}</span>
            <span className="l-errand-dmg" style={{ color: "#8fd28a" }}>
              {fmtMoney(c.pay)}
            </span>
          </div>
          <span className="l-errand-bar" style={{ width: "100%", display: "block", marginTop: 6 }}>
            <i style={{ width: `${Math.round((c.done / Math.max(1, c.of)) * 100)}%`, background: "#f3d27a" }} />
          </span>
        </div>
      )}
      {bar && (
        <div
          className="absolute l-feed gold"
          style={{
            left: "50%",
            bottom: 190,
            transform: "translateX(-50%)",
            display: "flex",
            gap: 12,
            alignItems: "center",
          }}
          data-lamp-builder-bar={bar.label}
        >
          <span>{bar.label}</span>
          <span className="l-errand-bar" style={{ width: 160, position: "relative" }}>
            <i
              style={{
                width: `${Math.round(Math.max(0, Math.min(1, bar.k)) * 100)}%`,
                background: bar.red !== undefined && bar.k > bar.red ? "var(--l-red)" : "#f3d27a",
                transition: bar.red !== undefined ? "width 0.2s linear" : undefined,
              }}
            />
            {bar.red !== undefined && (
              <b
                style={{
                  position: "absolute",
                  left: `${Math.round(bar.red * 100)}%`,
                  top: -2,
                  bottom: -2,
                  width: 2,
                  background: "var(--l-red)",
                }}
              />
            )}
          </span>
        </div>
      )}
    </>
  );
}
