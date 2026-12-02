"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useRef, useState } from "react";
import { lang } from "@/lib/i18n";
import { contractLine, SAW_MS } from "@/world/builder-math";
import { useHud } from "@/world/store";

// (plan 148) The builder's work on the lamp HUD: my contract's card top left (Transport's errand's look: the plot, the
// pieces done of them, the pay), and one bar low in the middle while there's work under way — the axe's swings at a
// tree (of those it takes), the saw running, the hammer's act on a piece (mine at my contract, or build mode's placing
// when building costs: hud.buildHammer).

export function LampBuilder() {
  const self = useHud((s) => s.builder);
  const buildHammer = useHud((s) => s.buildHammer);
  const errand = useHud((s) => !!s.transport?.run);
  const order = useHud((s) => !!s.crime?.order);
  const [, tick] = useState(0);
  // (when the hammer's act began: the server says only till when)
  const hammerFrom = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const busy = !!self && (self.sawUntil > Date.now() || !!self.hammer);
  useEffect(() => {
    if (!busy && !buildHammer) return;
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [busy, buildHammer]);
  const pt = lang() === "pt";
  const now = Date.now();
  const c = self?.contract ?? null;
  let bar: { label: string; k: number } | null = null;
  if (self?.chop && self.chop.of > 0)
    bar = {
      label: pt ? `Cortando · ${self.chop.hits}/${self.chop.of}` : `Chopping · ${self.chop.hits}/${self.chop.of}`,
      k: self.chop.hits / self.chop.of,
    };
  else if (self && self.sawUntil > now)
    bar = { label: pt ? "Serrando a tora" : "Sawing the log", k: 1 - (self.sawUntil - now) / SAW_MS };
  else if (self?.hammer && self.hammer.until > now) {
    const key = `${self.hammer.piece}|${self.hammer.until}`;
    if (hammerFrom.current.key !== key) hammerFrom.current = { key, at: now };
    const from = hammerFrom.current.at;
    bar = { label: pt ? "Martelando" : "Hammering", k: (now - from) / Math.max(1, self.hammer.until - from) };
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
            {c.lotName}
            {c.forName ? ` · ${pt ? "para" : "for"} ${c.forName}` : ""}
          </div>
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
          <span className="l-errand-bar" style={{ width: 160 }}>
            <i style={{ width: `${Math.round(Math.max(0, Math.min(1, bar.k)) * 100)}%`, background: "#f3d27a" }} />
          </span>
        </div>
      )}
    </>
  );
}
