"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import {
  CARGO,
  dockLetter,
  type FareMood,
  KIND_NAME,
  type LoadDone,
  loadLine,
  MOODS,
  RULES,
  stopName,
  warmth,
} from "@yutopia/shared/transport";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { useHud } from "@/world/store";

// (plan 145) GTA's objective, top left: the load I've taken — what and where to, its clock (red once late), food's
// warmth (F4a), its damage (F2a), where its boxes are (in my hands, in vehicles, handed over), what to do next.

/** (plan 168 phase 11) what each mood tips for, in a few words */
const MOOD_TIP: Record<FareMood, [string, string]> = {
  hurry: ["tips for speed", "gorjeta pela rapidez"],
  nervous: ["tips for a gentle ride", "gorjeta pela suavidade"],
  chatty: ["tips for a good ride", "gorjeta por uma boa corrida"],
  sleepy: ["tips for no jolts", "gorjeta por não sacudir"],
  tourist: ["tips for the long way", "gorjeta pelo caminho longo"],
};

const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(Math.abs(ms) / 1000));
  return `${ms < 0 ? "−" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** (plan 151 phase 4) A load done: its lines counted up one after another — the pay, the tip, the chain, what was
 *  taken off — then its total; gone after ~7 s (transport.ts clears it). */
function DoneCard({ d, pt }: { d: LoadDone & { at: number }; pt: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 50);
    return () => clearInterval(id);
  }, []);
  const lines: [string, number][] = [
    [
      pt ? "Pagamento" : "Pay",
      d.pay -
        (d.tip ?? 0) -
        (d.chain ?? 0) -
        (d.own ?? 0) -
        (d.dock ?? 0) +
        (d.late ?? 0) +
        (d.damage ?? 0) +
        (d.mat ?? 0),
    ],
    [pt ? "Gorjeta" : "Tip", d.tip ?? 0],
    [pt ? "Carro próprio" : "Own car", d.own ?? 0],
    [
      d.chainK ? `${pt ? "Sequência" : "Chain"} +${Math.round(d.chainK * 100)}%` : pt ? "Sequência" : "Chain",
      d.chain ?? 0,
    ],
    // (plan 168 F2a: the back-ins' grade — A, B, C, D — and what it added)
    [
      d.dockG !== undefined ? `${pt ? "Encostada" : "Docking"} ${dockLetter(d.dockG)}` : pt ? "Encostada" : "Docking",
      d.dock ?? 0,
    ],
    [pt ? "Atraso" : "Late", -(d.late ?? 0)],
    [pt ? "Avarias" : "Damage", -(d.damage ?? 0)],
    [pt ? "Deixado no capacho" : "Left on the mat", -(d.mat ?? 0)],
  ];
  const shown = lines.filter(([, v], i) => i === 0 || Math.abs(v) >= 0.5);
  const t = (performance.now() - d.at) / 1000;
  // (each line counts up in 0.45 s, the next after it; the total last)
  const STEP = 0.45;
  const k = (i: number) => Math.max(0, Math.min(1, (t - i * STEP) / STEP));
  const total = shown.reduce((a, [, v], i) => a + v * k(i), 0);
  const notes = [
    // (plan 168 phase 13: how far it was)
    d.dist ? `${(d.dist / 1000).toFixed(1)} km` : "",
    d.meter ? `${pt ? "taxímetro" : "meter"} ${fmtMoney(d.meter)}` : "",
    d.rough ? `${pt ? "gorjeta perdida no solavanco" : "tip lost to a rough ride"} ${fmtMoney(d.rough)}` : "",
    d.given < d.n ? `${d.given}/${d.n} ${pt ? "entregues" : "delivered"}` : "",
    // (plan 168 phase 7: what the receivers wouldn't have)
    d.refused ? `${d.refused} ${pt ? "recusado (estragado): sem pagamento" : "refused (ruined): unpaid"}` : "",
  ].filter(Boolean);
  const where = d.from && d.to ? `${stopName(d.from, pt)} → ${stopName(d.to, pt)}` : "";
  return (
    <div className="l-errand-done" data-errand-done="">
      <div className="l-cap">
        {d.given < d.n ? (pt ? "Entrega parcial" : "Part delivered") : pt ? "Entregue" : "Delivered"} ·{" "}
        {KIND_NAME[d.kind][pt ? 1 : 0]}
      </div>
      {where && <div className="l-errand-what">{where}</div>}
      {shown.map(([name, v], i) =>
        t >= i * STEP ? (
          <div key={name} className={`l-errand-pay${v < 0 ? " minus" : ""}`}>
            <span>{name}</span>
            <b>
              {v < 0 ? "−" : "+"}
              {fmtMoney(Math.abs(v) * k(i))}
            </b>
          </div>
        ) : null,
      )}
      <div className="l-errand-pay total">
        <span>{pt ? "Total" : "Total"}</span>
        <b>{fmtMoney(Math.max(0, total))}</b>
      </div>
      {notes.length > 0 && <div className="l-errand-count">{notes.join(" · ")}</div>}
    </div>
  );
}

/** (plan 159 F4b) A hand-over at a stop: a rubber stamp slammed across the screen — "DELIVERED · 2/3" —, the stop
 *  under it, its share of the pay counted (or "left on the mat"); gone after ~2.6 s (transport.ts clears it). */
export function LampStamp() {
  const h = useHud((s) => s.transportHanded);
  if (!h) return null;
  const pt = lang() === "pt";
  // (plan 168 phase 7, F6b: the stamp says what counted — refused, dented, by the clock)
  const refused = h.state === "refused";
  const word = h.out
    ? pt
      ? "No capacho"
      : "On the mat"
    : refused
      ? pt
        ? "Recusado"
        : "Refused"
      : pt
        ? "Entregue"
        : "Delivered";
  const counted = [
    h.state === "dented" ? (pt ? "amassado" : "dented") : "",
    !refused && h.refused ? (pt ? `${h.refused} recusado` : `${h.refused} refused`) : "",
    h.when === "early" ? (pt ? "adiantado" : "early") : h.when === "late" ? (pt ? "atrasado" : "late") : "",
  ].filter(Boolean);
  return (
    <div className="absolute l-stamp-wrap" data-lamp-stamp="" key={h.at}>
      <div className={`l-stamp${h.out || refused ? " out" : ""}`}>
        <div className="l-stamp-word">
          {word} · {h.i}/{h.n}
        </div>
        {counted.length > 0 && <div className="l-stamp-sub">{counted.join(" · ")}</div>}
        {h.said && <div className="l-stamp-sub">“{h.said[pt ? 1 : 0]}”</div>}
        <div className="l-stamp-sub">
          {stopName(h.stop, pt)}
          {h.pay > 0 && (
            <>
              {" · "}
              <b>+{fmtMoney(h.pay)}</b>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** (plan 159 F4b) A run's stops, each ticked as it's handed over; the one I'm headed for lit. */
function Stops({ run, pt }: { run: NonNullable<ReturnType<typeof useRun>>; pt: boolean }) {
  if (run.to.length < 2 || (run.kind !== "parcels" && run.kind !== "cargo")) return null;
  const next = run.to.find((s) => !s.done);
  return (
    <div className="l-errand-stops" data-errand-stops="">
      {run.to.slice(0, 8).map((s, i) => (
        <div key={`${s.name}|${i}`} className={s.done ? "done" : s === next ? "next" : ""}>
          <i>{s.done ? "✓" : i + 1}</i>
          <span>{stopName(s, pt)}</span>
          {s.done && s.out ? <small>{pt ? "capacho" : "mat"}</small> : null}
        </div>
      ))}
    </div>
  );
}
const useRun = () => useHud((s) => s.transport?.run ?? null);

export function LampErrand() {
  const done = useHud((s) => s.transportDone);
  const run = useRun();
  const at = useHud((s) => s.transportAt);
  const held = useHud((s) => s.held?.kind ?? "");
  const winded = useHud((s) => s.winded);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [run]);
  const pt = lang() === "pt";
  if (!run)
    return done ? (
      <div className="absolute l-glow l-errand" style={{ left: 36, top: 30, width: 340 }} data-lamp-errand="">
        <DoneCard d={done} pt={pt} />
      </div>
    ) : null;
  const since = performance.now() - at;
  // (food's clock runs from the pick-up, as its pay does — the warmth's; anything else's from when it was taken)
  const ms = run.kind === "food" ? (run.hotMs > 0 ? run.hotMs + since : 0) : run.ms + since;
  const left = run.time - ms;
  const hot = run.kind === "food" && run.hotMs > 0 ? warmth(run.hotMs + since, run.time) : null;
  const inside = run.aboard.reduce((a, b) => a + b.n, 0);
  // (the worst of its vehicles' backs)
  const back =
    (["open", "loose", "strapped", "shut"] as const).find((s) => run.aboard.some((a) => a.back === s)) ?? null;
  const cargo = run.cargo ? CARGO[run.cargo].name[pt ? 1 : 0] : "";
  const next = run.leg ? stopName(run.leg, pt) : "";
  const what =
    run.kind === "taxi"
      ? run.fare === "on"
        ? pt
          ? `Leve até ${next}`
          : `Drive them to ${next}`
        : pt
          ? `Busque o passageiro · ${next}`
          : `Pick up the fare · ${next}`
      : run.kind === "bus"
        ? pt
          ? `Próxima parada · ${next}`
          : `Next stop · ${next}`
        : run.hook === "yard" || run.hook === "off"
          ? pt
            ? `Engate a carreta de ré · ${run.hook === "yard" ? stopName(run.from, true) : "onde ficou"}`
            : `Back under the trailer · ${run.hook === "yard" ? stopName(run.from) : "where it was left"}`
          : run.hook === "on"
            ? pt
              ? `Entre de ré na vaga de ${next} e solte a carreta`
              : `Back it into ${next}'s bay and drop it`
            : run.hand > 0 || (run.pack ?? 0) > 0
              ? pt
                ? `Leve até ${next}`
                : `Take it to ${next}`
              : run.left > 0
                ? pt
                  ? `Pegue em ${stopName(run.from, true)}`
                  : `Pick up at ${stopName(run.from)}`
                : pt
                  ? `Siga para ${next}`
                  : `On to ${next}`;
  return (
    <div className="absolute l-glow l-errand" style={{ left: 36, top: 30, width: 340 }} data-lamp-errand="">
      <div className="l-cap">
        {pt ? "Transporte" : "Transport"} · {KIND_NAME[run.kind][pt ? 1 : 0]}
      </div>
      <div className="l-errand-line">{loadLine(run, pt)}</div>
      <div className="l-errand-what">{what}</div>
      <div className="l-errand-row">
        <span className={left < 0 ? "late" : left < 30_000 ? "soon" : ""} data-errand-clock="">
          {mmss(left)}
        </span>
        {hot !== null && (
          <span className="l-errand-bar" title={pt ? "Calor" : "Warmth"}>
            <i style={{ width: `${Math.round(hot * 100)}%`, background: hot > 0.5 ? "#e0893a" : "#7aa6c8" }} />
          </span>
        )}
        {run.chain > 0 && (
          <span className="l-errand-chain" title={pt ? "Sequência" : "Chain bonus"}>
            ×{(1 + run.chain).toFixed(1)}
          </span>
        )}
        {(run.docks?.length ?? 0) > 0 && (
          <span className="l-errand-chain" title={pt ? "Encostadas" : "Docking"} data-errand-docks="">
            {(run.docks ?? []).map((g) => dockLetter(g)).join(" ")}
          </span>
        )}
        {run.damage > 0.01 && (
          <span className="l-errand-dmg">
            {pt ? "avarias" : "damage"} {Math.round(run.damage * 100)}%
          </span>
        )}
      </div>
      {run.cargo && (
        <div className="l-errand-count">
          {[
            run.left > 0 ? `${run.left} ${pt ? "a pegar" : "to pick up"}` : "",
            run.hand > 0 ? `${run.hand} ${pt ? "na mão" : "in hand"}` : "",
            (run.pack ?? 0) > 0 ? `${run.pack} ${pt ? "na mochila térmica" : "in the backpack"}` : "",
            inside > 0 ? `${inside} ${pt ? "no veículo" : "aboard"}` : "",
            `${run.given}/${run.n} ${pt ? "entregues" : "delivered"}`,
            run.lost > 0 ? `${run.lost} ${pt ? "perdidos" : "lost"}` : "",
          ]
            .filter(Boolean)
            .join(" · ")}{" "}
          <small>{cargo}</small>
        </div>
      )}
      {/* (plan 168 phase 8, F7a) picked up inside: the cook's still on it; the clerk's bringing them out */}
      {run.from?.inside && run.left > 0 && run.hand === 0 && (
        <div className="l-cap" style={{ marginTop: 4 }}>
          {run.kind === "food"
            ? run.cook
              ? pt
                ? `Lá dentro, no balcão da cozinha — no fogo: ${Math.ceil(run.cook / 1000)} s`
                : `Inside, at the pass — still cooking: ${Math.ceil(run.cook / 1000)} s`
              : pt
                ? "Lá dentro, no balcão da cozinha — pedido pronto"
                : "Inside, at the pass — order's up"
            : pt
              ? `Lá dentro, no balcão — ${run.ready ?? 0} no balcão`
              : `Inside, at the counter — ${run.ready ?? 0} on the counter`}
        </div>
      )}
      {/* (plan 168 phase 6, F4a) a pip a box still mine: whole, dented, ruined — and its cargo's rule */}
      {run.cargo && run.n <= 24 && (
        <div className="l-cap" style={{ marginTop: 4, letterSpacing: 1 }}>
          {Array.from({ length: Math.max(0, run.n - run.given - run.lost) }, (_, i) => {
            const ruin = run.ruined ?? 0;
            const dent = run.dented ?? 0;
            const st = i < ruin ? 2 : i < ruin + dent ? 1 : 0;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: pips, by place
              <span key={i} style={{ color: ["#5c7a3a", "#c98a1b", "#b03a2e"][st] }}>
                {["■", "◩", "□"][st]}
              </span>
            );
          })}{" "}
          <small>{RULES[run.cargo].note[pt ? 1 : 0]}</small>
        </div>
      )}
      {/* (plan 168 phase 5, F3a) the back's state: open or unstrapped, it can spill */}
      {back && (
        <div
          className="l-cap"
          style={{ marginTop: 4, color: back === "open" || back === "loose" ? "#c0392b" : undefined }}
        >
          {
            {
              open: pt ? "Traseira aberta — feche antes de sair" : "Back open — shut it before you go",
              loose: pt ? "Carga solta — amarre (ao lado da caçamba)" : "Load loose — strap it down (beside the bed)",
              shut: pt ? "Traseira fechada" : "Back shut",
              strapped: pt ? "Carga amarrada" : "Load strapped down",
            }[back]
          }
        </div>
      )}
      {run.dockHand?.self && (
        <div className="l-errand-count" data-errand-forklift="">
          {pt ? "Na empilhadeira" : "On the forklift"} · {run.dockHand.left} {pt ? "paletes" : "pallets"}
          {run.dockHand.fork ? (pt ? " · um no garfo" : " · one on the forks") : ""} ·{" "}
          {run.dockHand.fork
            ? run.dockHand.dir === "in"
              ? pt
                ? "garfo no alto, ao caminhão"
                : "forks up, to the truck"
              : pt
                ? "garfo no chão, na pilha"
                : "forks down, at the stack"
            : run.dockHand.dir === "in"
              ? pt
                ? "garfo no chão, na pilha"
                : "forks down, at the stack"
              : pt
                ? "garfo no alto, ao caminhão"
                : "forks up, to the truck"}{" "}
          · <b>I</b> {pt ? "sobe" : "up"} <b>K</b> {pt ? "desce" : "down"}
        </div>
      )}
      {run.dockHand?.night && !run.dockHand.self && (
        <div className="l-errand-count" data-errand-nohand="">
          {pt ? "Sem ajudante a esta hora · pegue a empilhadeira" : "No dock hand at this hour · take the forklift"} ·{" "}
          {run.dockHand.left} {pt ? "paletes" : "pallets"}
        </div>
      )}
      {run.dockHand && !run.dockHand.self && !run.dockHand.night && (
        <div className="l-errand-count" data-errand-dockhand="">
          {run.dockHand.dir === "in"
            ? pt
              ? "Ajudante carregando"
              : "Dock hand loading"
            : pt
              ? "Ajudante descarregando"
              : "Dock hand unloading"}{" "}
          · {run.dockHand.left} {pt ? "paletes" : "pallets"} ·{" "}
          {Math.ceil(Math.max(0, run.dockHand.next - since) / 1000)} s
        </div>
      )}
      <Stops run={run} pt={pt} />
      {run.kind === "taxi" && run.mood && (
        <div className="l-errand-count" data-errand-mood="">
          {pt ? "passageiro" : "fare"}: <b>{MOODS[run.mood].name[pt ? 1 : 0]}</b>
          {" · "}
          {MOOD_TIP[run.mood][pt ? 1 : 0]}
          {run.luggage ? (pt ? " · mala no porta-malas" : " · a case in the boot") : ""}
        </div>
      )}
      {run.kind === "taxi" && run.fare === "on" && (
        <div className="l-errand-count" data-errand-meter="">
          {pt ? "taxímetro" : "meter"} <b>{fmtMoney(run.meter)}</b> · {(run.meterM / 1000).toFixed(1)} km
          {run.rough > 0 ? ` · ${run.rough} × ${pt ? "solavanco" : "rough"}` : ""}
        </div>
      )}
      {run.kind === "bus" &&
        (() => {
          // (plan 168 phase 12: the timetable on the dash — the stop ahead against its time —, the doors, the bell)
          const i = run.to.findIndex((s) => !s.done);
          const st = i >= 0 ? run.to[i] : null;
          const off = st?.due ? st.due - (run.ms + since) : 0;
          const d = run.doors ?? 0;
          const doors =
            d === 3
              ? pt
                ? "portas abertas"
                : "doors open"
              : d === 1
                ? pt
                  ? "porta da frente aberta"
                  : "front door open"
                : d === 2
                  ? pt
                    ? "porta de trás aberta"
                    : "back door open"
                  : pt
                    ? "portas fechadas"
                    : "doors shut";
          return (
            <>
              {st && (
                <div className="l-errand-count" data-errand-table="">
                  {pt ? "horário" : "timetable"} ·{" "}
                  <b className={off < 0 ? "late" : ""}>
                    {off < 0
                      ? `${pt ? "atrasado" : "late"} ${mmss(-off)}`
                      : off > 45_000
                        ? `${pt ? "adiantado" : "early"} ${mmss(off)}`
                        : `${pt ? "no horário" : "on time"} ${mmss(off)}`}
                  </b>
                  {run.bell ? (pt ? " · 🔔 parada solicitada" : " · 🔔 stop requested") : ""}
                </div>
              )}
              <div className="l-errand-count" data-errand-hold="">
                {doors}
                {run.kneel ? (pt ? " · ajoelhado" : " · knelt") : ""}
                {run.hold > 0 ? ` · ${Math.ceil(Math.max(0, run.hold - since) / 1000)} s` : ""}
                {run.kerb !== undefined && d > 0 ? ` · ${pt ? "meio-fio" : "kerb"} ${Math.round(run.kerb * 100)}%` : ""}
              </div>
              <div className="l-cap" style={{ marginTop: 4 }}>
                {pt ? "1 porta da frente · 2 porta de trás · 3 ajoelhar" : "1 front door · 2 back door · 3 kneel"}
              </div>
            </>
          );
        })()}
      {done && <DoneCard d={done} pt={pt} />}
      {held.startsWith("load_") || held === "trolley" ? (
        <div className="l-cap" style={{ marginTop: 6 }}>
          {held === "trolley"
            ? pt
              ? "G · estacionar o carrinho · devagar no meio-fio"
              : "G · park the trolley · slow over a kerb"
            : pt
              ? "G · segure: pousar · toque: largar"
              : "G · hold: set down · tap: drop"}
          {winded ? (pt ? " · sem fôlego: pouse um instante" : " · out of breath: set it down a moment") : ""}
        </div>
      ) : null}
    </div>
  );
}
