"use client";

// Plan 140 (docs/plan/140-the-second-wheel.md): RDR2's second wheel — Tab held, R turns the weapon wheel to it. The
// weapon wheel's frame and look (plan 125's LampWheel): eight sectors round the middle, the mouse points, Q/E (or the
// mouse wheel) through a sector's entries, Tab let go does it. Loaded the first time it's shown (the page's code as it
// was); its doings are world/things.ts.
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useWorld } from "@/components/hud/ctx";
import { asset } from "@/lib/asset";
import { useTr } from "@/lib/i18n";
import { entryAt, sectorLive, startIx, type ThingEntry, type ThingSector, thingSectors } from "@/lib/things";
import { hud, useHud } from "@/world/store";
import { thingsInput, thingsStore } from "@/world/things";
import { WheelHeader, wheelScale } from "./WheelHeader";

// each sector's white picture where its entry has none of its own (a shirt, a hat, a fork, a cross, a lantern, a
// board, a flame, a camera)
const ICON: Record<ThingSector["key"], string> = {
  clothes: "M18 8 l8 -4 q4 6 12 6 q8 0 12 -6 l8 4 l10 12 l-9 7 l-5 -5 v34 h-32 v-34 l-5 5 l-9 -7z",
  wear: "M8 38 q22 -10 48 0 l-6 -3 q-2 -16 -18 -16 q-16 0 -18 16z M14 38 q18 5 36 0",
  eat: "M20 6 v18 q0 6 5 7 v27 h4 v-27 q5 -1 5 -7 v-18 h-3 v16 h-2 v-16 h-3 v16 h-2 v-16z M44 6 q-8 6 -8 20 q0 6 5 7 v25 h4 v-52z",
  heal: "M24 6 h16 v18 h18 v16 h-18 v18 h-16 v-18 h-18 v-16 h18z",
  gear: "M32 4 q-24 2 -26 26 h52 q-2 -24 -26 -26z M31 30 v24 q0 6 -6 6 q-5 0 -5 -5 h3 q0 2 2 2 q3 0 3 -3 v-24z",
  ride: "M6 28 h52 q4 0 4 4 q0 4 -4 4 h-52 q-4 0 -4 -4 q0 -4 4 -4z M14 40 a4 4 0 1 0 0.1 0z M50 40 a4 4 0 1 0 0.1 0z",
  outdoors:
    "M32 4 q10 14 4 24 q8 -4 8 -12 q8 10 4 22 q-4 12 -16 12 q-12 0 -16 -12 q-3 -10 4 -18 q0 8 6 10 q-6 -14 6 -26z M12 56 l40 -6 M12 50 l40 6",
  memories: "M8 18 h12 l4 -6 h16 l4 6 h12 v34 h-48z M32 24 a10 10 0 1 0 0.1 0z",
};

export default function ThingsWheel() {
  const t = useTr();
  const pt = t("hallway") === "Corredor";
  const c = useWorld();
  const sel = useHud((s) => s.lamp.thingSel);
  const ixs = useHud((s) => s.lamp.thingIx);
  const lamp = useHud((s) => s.lamp);
  const mine = useSyncExternalStore(thingsStore.subscribe, thingsStore.get, thingsStore.get);
  const acc = useRef({ x: 0, y: 0 });
  // the mouse (the pointer's locked: by how far it moves) points at a sector, as the weapon wheel's; its wheel turns
  // through the sector's entries (Q/E's)
  useEffect(() => {
    acc.current = { x: 0, y: 0 };
    const on = (e: MouseEvent) => {
      if (Math.abs(e.movementX) > 150 || Math.abs(e.movementY) > 150) return;
      const a = acc.current;
      a.x = Math.max(-120, Math.min(120, a.x + e.movementX));
      a.y = Math.max(-120, Math.min(120, a.y + e.movementY));
      if (Math.hypot(a.x, a.y) < 28) return;
      const ang = Math.atan2(a.y, a.x) + Math.PI / 2;
      const i = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
      if (i !== hud.get().lamp.thingSel) hud.set((s) => ({ lamp: { ...s.lamp, thingSel: i } }));
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      thingStep(e.deltaY > 0 ? 1 : -1);
    };
    window.addEventListener("mousemove", on);
    window.addEventListener("wheel", wheel, { passive: false, capture: true });
    return () => {
      window.removeEventListener("mousemove", on);
      window.removeEventListener("wheel", wheel, { capture: true });
    };
  }, []);
  const snow = useMemo(() => {
    let r = 4242;
    const rnd = () => {
      r = (r * 16807) % 2147483647;
      return r / 2147483647;
    };
    return Array.from({ length: 110 }, () => {
      const near = rnd() < 0.08;
      return {
        x: rnd() * 100,
        y: rnd() * 100,
        s: near ? 10 + rnd() * 14 : 1.5 + rnd() * rnd() * 6,
        b: near ? 4 + rnd() * 4 : rnd() < 0.3 ? 1 + rnd() * 2 : 0,
        o: 0.45 + rnd() * 0.5,
      };
    });
  }, []);
  // (lamp and mine: read so the sectors follow what's carried and the outfits fetched)
  void lamp;
  void mine;
  if (!c) return null;
  const sectors = thingSectors(thingsInput(c));
  const cx = typeof window !== "undefined" ? window.innerWidth / 2 : 720;
  const cy = typeof window !== "undefined" ? window.innerHeight / 2 : 450;
  const R0 = 150;
  const R1 = 300;
  const n = 8;
  const gap = 0.03;
  const k = wheelScale(cy);
  const pt2 = (r: number, a: number) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  const cur = sectors[sel];
  const curIx = ixs[sel] ?? 0;
  const pick = cur ? entryAt(cur, curIx) : null;
  const nm = (e: { en: string; pt: string }) => (pt ? e.pt : e.en);
  const picOf = (e: ThingEntry | null) => {
    if (!e) return null;
    if (e.key.startsWith("outfit:")) return mine.pics[Number(e.key.slice(7))] ?? null;
    return e.item ? asset(`/life/items/${e.item}.webp`) : null;
  };
  return (
    <div className="absolute inset-0" data-things-wheel={sel} style={{ pointerEvents: "none" }}>
      <div
        className="absolute inset-0"
        style={{
          backdropFilter: "grayscale(.55) brightness(.82) blur(2.5px)",
          background:
            "radial-gradient(ellipse 70% 60% at 50% 48%,rgba(255,196,130,.14),transparent 70%),radial-gradient(ellipse at 50% 50%,transparent 45%,rgba(8,6,4,.5) 100%)",
        }}
      />
      {snow.map((f, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: flakes are only places
          key={i}
          className="absolute"
          style={{
            left: `${f.x}%`,
            top: `${f.y}%`,
            width: f.s,
            height: f.s,
            borderRadius: f.s,
            background: `rgba(255,255,255,${f.o})`,
            filter: f.b ? `blur(${f.b}px)` : undefined,
            boxShadow: `0 0 ${f.s * 2}px rgba(255,255,255,.35)`,
          }}
        />
      ))}
      {/* the wheel and its header, as big as the window's height lets them be (the keys below as they are) */}
      <div className="absolute inset-0" style={{ transform: `scale(${k})`, transformOrigin: `${cx}px ${cy}px` }}>
        <svg className="absolute" style={{ left: 0, top: 0, width: "100%", height: "100%" }} aria-hidden="true">
          <defs>
            <radialGradient id="twSeg" gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={R1}>
              <stop offset={R0 / R1} stopColor="rgba(6,6,8,.58)" />
              <stop offset="1" stopColor="rgba(20,20,24,.34)" />
            </radialGradient>
            <radialGradient id="twSel" gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={R1}>
              <stop offset={R0 / R1} stopColor="rgba(243,215,140,.18)" />
              <stop offset="1" stopColor="rgba(255,244,214,.44)" />
            </radialGradient>
          </defs>
          <circle cx={cx} cy={cy} r={R1 + 10} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r={R0 - 8} fill="rgba(0,0,0,.12)" stroke="rgba(243,215,140,.35)" strokeWidth="1.2" />
          {sectors.map((s, i) => {
            const a0 = -Math.PI / 2 - Math.PI / n + (i * 2 * Math.PI) / n + gap;
            const a1 = a0 + (2 * Math.PI) / n - 2 * gap;
            const on = i === sel;
            const d = `M${pt2(R0, a0)} L${pt2(R1, a0)} A${R1} ${R1} 0 0 1 ${pt2(R1, a1)} L${pt2(R0, a1)} A${R0} ${R0} 0 0 0 ${pt2(R0, a0)}Z`;
            const arc = `M${pt2(R1 - 4, a0 + 0.01)} A${R1 - 4} ${R1 - 4} 0 0 1 ${pt2(R1 - 4, a1 - 0.01)}`;
            return (
              <g key={s.key}>
                <path
                  d={d}
                  fill={`url(#${on ? "twSel" : "twSeg"})`}
                  stroke={on ? "rgba(255,255,255,.5)" : "rgba(255,255,255,.08)"}
                />
                {on && (
                  <>
                    <path
                      d={arc}
                      fill="none"
                      stroke="#f3d27a"
                      strokeWidth="10"
                      opacity=".5"
                      style={{ filter: "blur(4px)" }}
                    />
                    <path d={arc} fill="none" stroke="#f3d27a" strokeWidth="6" />
                  </>
                )}
              </g>
            );
          })}
        </svg>
        {sectors.map((s, i) => {
          const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
          const mr = (R0 + R1) / 2 + 6;
          const lr = R1 + (i === sel ? 50 : 26);
          const on = i === sel;
          const live = sectorLive(s);
          const e = entryAt(s, ixs[i] ?? startIx(s));
          const pic = picOf(e);
          const outfit = !!e?.key.startsWith("outfit:");
          return (
            <div key={s.key}>
              <div
                className="absolute"
                data-thing-sector={s.key}
                style={{
                  left: cx + Math.cos(a) * mr,
                  top: cy + Math.sin(a) * mr,
                  transform: "translate(-50%,-50%)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 6,
                  opacity: live ? (on ? 1 : 0.85) : 0.22,
                }}
              >
                {pic && !e?.soon ? (
                  // biome-ignore lint/performance/noImgElement: a picture made here or a static one
                  <img
                    src={pic}
                    alt=""
                    style={
                      outfit
                        ? { width: 64, height: 64, objectFit: "cover", borderRadius: 32, border: "2px solid #f3d27a33" }
                        : {
                            width: 110,
                            height: 50,
                            objectFit: "contain",
                            filter: on
                              ? "drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 12px rgba(255,226,160,.7)) drop-shadow(0 4px 6px rgba(0,0,0,.8))"
                              : "brightness(0) invert(1) drop-shadow(0 2px 3px rgba(0,0,0,.9))",
                          }
                    }
                  />
                ) : (
                  <svg viewBox="0 0 64 64" width="58" height="58" aria-hidden="true">
                    <path
                      d={ICON[s.key]}
                      fill={on ? "#f3d27a" : "#fff"}
                      stroke={on ? "#f3d27a" : "#fff"}
                      strokeWidth="1"
                    />
                  </svg>
                )}
                {e && s.entries.length > 1 && (
                  <span className="l-sh" style={{ font: "400 17px/1 var(--f-num)", color: on ? "#f3d27a" : "#fff" }}>
                    {((((ixs[i] ?? startIx(s)) % s.entries.length) + s.entries.length) % s.entries.length) + 1} |{" "}
                    {s.entries.length}
                  </span>
                )}
                {e?.n !== undefined && s.entries.length === 1 && (
                  <span className="l-sh" style={{ font: "400 19px/1 var(--f-num)", color: on ? "#f3d27a" : "#fff" }}>
                    ×{e.n}
                  </span>
                )}
              </div>
              <div
                className="absolute l-sh"
                style={{
                  left: cx + Math.cos(a) * lr,
                  top: cy + Math.sin(a) * lr,
                  transform: "translate(-50%,-50%)",
                  font: "800 12px/1 var(--f-sans)",
                  letterSpacing: ".16em",
                  textTransform: "uppercase",
                  color: on ? "#f3d27a" : "#fff",
                  background: `rgba(0,0,0,${on ? 0.6 : 0.42})`,
                  padding: "5px 9px",
                  borderRadius: 2,
                  whiteSpace: "nowrap",
                }}
              >
                <span style={{ opacity: 0.6, marginRight: 6 }}>{i + 1}</span>
                {nm(s)}
              </div>
            </div>
          );
        })}
        {/* the middle: what you'll do */}
        <div
          className="absolute"
          data-thing-pick={pick?.key ?? ""}
          style={{
            left: cx,
            top: cy,
            transform: "translate(-50%,-50%)",
            textAlign: "center",
            width: 260,
            textShadow: "0 0 2px #000, 0 2px 8px rgba(0,0,0,.9)",
          }}
        >
          {pick?.key.startsWith("outfit:") && picOf(pick) && (
            // biome-ignore lint/performance/noImgElement: a picture made here
            <img
              src={picOf(pick) ?? ""}
              alt=""
              style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 48, margin: "0 auto 8px" }}
            />
          )}
          <div style={{ font: "400 36px/1.05 var(--f-num)", letterSpacing: ".05em" }}>
            {pick ? nm(pick) : pt ? "Nada" : "Nothing"}
          </div>
          {pick && (pick.on || pick.note || pick.key.startsWith("wear:")) && (
            <div className="l-cap" style={{ marginTop: 8, color: pick.on ? "#f3d27a" : "#cfc7b4" }}>
              {pick.key.startsWith("wear:")
                ? pick.on
                  ? pt
                    ? "usando · soltar: tirar"
                    : "on · let go: take off"
                  : pick.off
                    ? pt
                      ? (pick.note?.[1] ?? "")
                      : (pick.note?.[0] ?? "")
                    : pt
                      ? "tirado · soltar: pôr"
                      : "off · let go: put on"
                : pick.on
                  ? pt
                    ? "usando agora"
                    : "wearing now"
                  : pt
                    ? (pick.note?.[1] ?? "")
                    : (pick.note?.[0] ?? "")}
            </div>
          )}
          {cur && cur.entries.length > 1 && (
            <div className="l-cap" style={{ marginTop: 10, color: "#cfc7b4" }}>
              ‹ {(((curIx % cur.entries.length) + cur.entries.length) % cur.entries.length) + 1} / {cur.entries.length}{" "}
              › · Q/E
            </div>
          )}
        </div>
        <WheelHeader page={1} cx={cx} cy={cy} r={R1} pt={pt} />
      </div>
      <div className="absolute l-keys l-sh" style={{ right: 44, bottom: 34 }}>
        <span>
          <span className="l-key">Mouse</span>
          {pt ? "Escolher" : "Pick"}
        </span>
        <span>
          <span className="l-key">Q/E</span>
          {pt ? "Trocar" : "Cycle"}
        </span>
        <span>
          <span className="l-key">Tab</span>
          {pt ? "Soltar para usar" : "Let go to use"}
        </span>
      </div>
    </div>
  );
}

/** Q/E or the mouse wheel: the pointed sector's next (or previous) entry. */
export function thingStep(d: number): void {
  hud.set((s) => {
    const ix = [...s.lamp.thingIx];
    ix[s.lamp.thingSel] = (ix[s.lamp.thingSel] ?? 0) + d;
    return { lamp: { ...s.lamp, thingIx: ix } };
  });
}
