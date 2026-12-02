"use client";

import { CARGO, KIND_NAME, warmth } from "@yutopia/shared/transport";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { useHud } from "@/world/store";

// (plan 145) GTA's objective, top left: the load I've taken — what and where to, its clock (red once late), food's
// warmth (F4a), its damage (F2a), where its boxes are (in my hands, in vehicles, handed over), what to do next.

const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(Math.abs(ms) / 1000));
  return `${ms < 0 ? "−" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function LampErrand() {
  const run = useHud((s) => s.transport?.run ?? null);
  const at = useHud((s) => s.transportAt);
  const held = useHud((s) => s.held?.kind ?? "");
  const [, tick] = useState(0);
  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [run]);
  if (!run) return null;
  const pt = lang() === "pt";
  const since = performance.now() - at;
  // (food's clock runs from the pick-up, as its pay does — the warmth's; anything else's from when it was taken)
  const ms = run.kind === "food" ? (run.hotMs > 0 ? run.hotMs + since : 0) : run.ms + since;
  const left = run.time - ms;
  const hot = run.kind === "food" && run.hotMs > 0 ? warmth(run.hotMs + since, run.time) : null;
  const inside = run.aboard.reduce((a, b) => a + b.n, 0);
  const cargo = run.cargo ? CARGO[run.cargo].name[pt ? 1 : 0] : "";
  const next = run.leg?.name ?? "";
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
        : run.hand > 0
          ? pt
            ? `Leve até ${next}`
            : `Take it to ${next}`
          : run.left > 0
            ? pt
              ? `Pegue em ${run.from.name}`
              : `Pick up at ${run.from.name}`
            : pt
              ? `Siga para ${next}`
              : `On to ${next}`;
  return (
    <div className="absolute l-glow l-errand" style={{ left: 36, top: 30, width: 340 }} data-lamp-errand="">
      <div className="l-cap">
        {pt ? "Transporte" : "Transport"} · {KIND_NAME[run.kind][pt ? 1 : 0]}
      </div>
      <div className="l-errand-line">{run.line}</div>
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
            inside > 0 ? `${inside} ${pt ? "no veículo" : "aboard"}` : "",
            `${run.given}/${run.n} ${pt ? "entregues" : "delivered"}`,
            run.lost > 0 ? `${run.lost} ${pt ? "perdidos" : "lost"}` : "",
          ]
            .filter(Boolean)
            .join(" · ")}{" "}
          <small>{cargo}</small>
        </div>
      )}
      {run.kind === "taxi" && run.fare === "on" && (
        <div className="l-errand-count">
          {pt ? "taxímetro" : "meter"} {(run.meterM / 1000).toFixed(1)} km
        </div>
      )}
      {held.startsWith("load_") || held === "trolley" ? (
        <div className="l-cap" style={{ marginTop: 6 }}>
          {pt ? "G · pôr no chão" : "G · set it down"}
        </div>
      ) : null}
    </div>
  );
}
