"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import type { WireCard } from "@/world/crime-keys";
import { BAG_REACH, bagShare, FENCE_AT, GOOD_NAMES, orderName, orderWhere, TAKE_MS } from "@/world/crime-math";
import { clock, lawBits } from "@/world/law-math";
import { useHud } from "@/world/store";
import { useWorld } from "../ctx";

// (plan 147) The criminal's work on the lamp HUD: the cards in the top middle with the law's — someone with a gun on me
// (H: hands up), the robbery's bag (GTA's: the § in it, the till's left, stay close) —; what's hot under the money (red,
// till the fence cleans it); my order's card top left (Transport's errand's look: the car, its clock, where to); and the
// hotwire's ring at the wheel.

const NONE: NonNullable<import("@yutopia/shared/crime").CrimeSelf["victims"]> = [];
/** (plan 170 phase 2) how a held person seems, how their body is — the card's words (no bar: read them) */
const MOOD: Record<string, readonly [string, string]> = {
  defiant: ["won't be told", "não obedece"],
  wary: ["wary — stalling", "desconfiado — enrolando"],
  scared: ["scared", "com medo"],
  terrified: ["terrified", "apavorado"],
};
const TILL_STAGE: Record<string, readonly [string, string]> = {
  hands: ["hands up", "mãos ao alto"],
  open: ["opening the drawer", "abrindo a gaveta"],
  bag: ["bagging it", "enchendo a sacola"],
  done: ["that's all there is", "é tudo o que tem"],
};
const STANCE: Record<string, readonly [string, string]> = {
  freeze: ["standing", "de pé"],
  hands: ["hands up", "mãos ao alto"],
  kneel: ["on their knees", "de joelhos"],
  prone: ["face down", "de bruços"],
};

/** the cards in the law's column, top middle (LampLaw draws them there) */
export function CrimeCards() {
  const aimed = useHud((s) => s.crimeAimed);
  const bag = useHud((s) => s.crime?.bag ?? null);
  const take = useHud((s) => s.crime?.take ?? null);
  const victims = useHud((s) => s.crime?.victims ?? NONE);
  const spray = useHud((s) => s.crimeSpray);
  const search = useHud((s) => s.crime?.search ?? null);
  // (plan 170 phase 13) a player I'm robbing; me, robbed
  const rob = useHud((s) => s.crime?.rob ?? null);
  const robbing = useHud((s) => s.crimeRobbing);
  const drill = useHud((s) => s.crime?.drill ?? null);
  const w = useWorld();
  const [far, setFar] = useState(0);
  const [, tick] = useState(0);
  // (how far I am from the till, a few times a second: "stay close" turns red as I go)
  useEffect(() => {
    if (!bag || !w) return;
    const id = setInterval(() => setFar(Math.hypot(w.me.x - bag.x, w.me.y - bag.y)), 200);
    return () => clearInterval(id);
  }, [bag, w]);
  // (my hands up already: the card's said its piece; the handover's and the police's clocks)
  useEffect(() => {
    if (!aimed && !take && !bag && !drill && !rob && !robbing && spray < Date.now()) return;
    const id = setInterval(() => tick((n) => n + 1), take || drill || rob || robbing || spray > Date.now() ? 100 : 400);
    return () => clearInterval(id);
  }, [aimed, take, bag, spray, drill, rob, robbing]);
  const pt = lang() === "pt";
  const me = w?.room?.state.players.get(w.room.sessionId);
  const handsUp = !!me && lawBits(me.law ?? 0).hands;
  const onMe = !!aimed && !handsUp && Date.now() < aimed.until;
  const eta = bag?.eta ? Math.max(0, Math.round((bag.eta - Date.now()) / 1000)) : 0;
  const rate = bag?.rate ?? 1;
  return (
    <>
      {/* (plan 153 phase 6) a gun on me: the screen's edge red, beating */}
      {onMe && <div className="l-crime-vignette" aria-hidden data-crime-vignette />}
      {take && (
        <div className="l-feed gold l-law-card" data-crime-take={take.npc}>
          <span className="l-cap">{pt ? "Passa a grana" : "Hand it over"}</span>
          <span className="l-errand-bar" style={{ width: 120 }}>
            <i
              style={{
                width: `${Math.round(Math.max(0, Math.min(1, 1 - (take.until - Date.now()) / (take.ms || TAKE_MS))) * 100)}%`,
                background: "#8fd28a",
              }}
            />
          </span>
          <span>{pt ? "fique perto" : "stay close"}</span>
        </div>
      )}
      {/* (plan 170 phase 2) pepper spray: the world white, clearing as it wears off */}
      {spray > Date.now() && (
        <div
          aria-hidden
          data-crime-spray
          style={{
            position: "fixed",
            inset: 0,
            pointerEvents: "none",
            zIndex: 40,
            background: "radial-gradient(circle, rgba(255,246,230,.97) 30%, rgba(255,214,170,.9) 100%)",
            opacity: Math.min(1, (spray - Date.now()) / 1500),
          }}
        />
      )}
      {victims.length > 0 && !bag && (
        <div className="l-feed l-law-card" data-crime-victims={victims.length}>
          <span className="l-cap">{pt ? "Na mira" : "At gunpoint"}</span>
          {victims.slice(0, 3).map((v) => (
            <span key={v.id} data-crime-victim={v.mood} data-crime-stance={v.stance}>
              <b>{(w?.room?.state.npcs?.get(v.id)?.name ?? "").split(" ")[0]}</b> —{" "}
              {(MOOD[v.mood] ?? MOOD.wary)[pt ? 1 : 0]}, {(STANCE[v.stance] ?? STANCE.hands)[pt ? 1 : 0]}
              {v.taken ? (pt ? " · já entregou" : " · gave it up") : ""}
            </span>
          ))}
          <span data-crime-read="" style={{ opacity: 0.85 }}>
            {
              (READ[MOOD_ORDER.find((m) => victims.some((v) => v.mood === m && !v.taken)) ?? "scared"] ?? READ.scared)[
                pt ? 1 : 0
              ]
            }
          </span>
          <span>
            <span className="l-key sm">G</span>{" "}
            {victims.every((v) => v.stance !== "freeze")
              ? pt
                ? "“No chão!”"
                : "“Down!”"
              : pt
                ? "“Mãos pra cima!”"
                : "“Hands up!”"}{" "}
            <span className="l-key sm">Z</span> {pt ? "“A carteira!”" : "“Wallet!”"}
          </span>
        </div>
      )}
      {drill && (
        <div className="l-feed gold l-law-card" data-crime-drill>
          <span className="l-cap">{pt ? "O cofre" : "The safe"}</span>
          <span className="l-errand-bar" style={{ width: 120 }}>
            <i
              style={{
                width: `${Math.round(Math.max(0, Math.min(1, 1 - (drill.until - Date.now()) / (drill.ms || 1))) * 100)}%`,
                background: "#e0a53b",
              }}
            />
          </span>
          <span>{pt ? "fique no cofre" : "stay on it"}</span>
        </div>
      )}
      {search && (
        <div className="l-feed gold l-law-card" data-crime-search={search.npc}>
          <span className="l-cap">{pt ? "Revistando" : "Searching"}</span>
          <span>{pt ? "fique junto" : "stay with them"}</span>
        </div>
      )}
      {rob && (
        <div className="l-feed gold l-law-card" data-crime-rob={rob.sid}>
          <span className="l-cap">
            {rob.down ? (pt ? "Revistando" : "Searching") : pt ? "A entrega" : "The hand-over"} · {rob.name}
          </span>
          <span className="l-errand-bar" style={{ width: 120 }}>
            <i
              style={{
                width: `${Math.round(Math.max(0, Math.min(1, 1 - (rob.until - Date.now()) / (rob.ms || 1))) * 100)}%`,
                background: "#e0a53b",
              }}
            />
          </span>
          <span>{pt ? "fique junto, a arma neles" : "stay close, the gun on them"}</span>
        </div>
      )}
      {robbing && robbing.until > Date.now() - 400 && (
        <div className="l-feed warn l-law-card" data-crime-robbing={robbing.down ? "down" : "hands"}>
          <span>
            <b>{robbing.by}</b>{" "}
            {robbing.down
              ? pt
                ? "está revistando você"
                : "is going through your pockets"
              : pt
                ? "está pegando seu dinheiro"
                : "is taking your cash"}
          </span>
          <span className="l-errand-bar" style={{ width: 120 }}>
            <i
              style={{
                width: `${Math.round(Math.max(0, Math.min(1, (Date.now() - robbing.at) / Math.max(1, robbing.until - robbing.at))) * 100)}%`,
                background: "#d2604a",
              }}
            />
          </span>
          {!robbing.down && (
            <span>
              {pt ? "um passo pra longe, ou" : "step off, or"} <span className="l-key sm">H</span>{" "}
              {pt ? "baixe as mãos — por sua conta" : "drop your hands — at your risk"}
            </span>
          )}
        </div>
      )}
      {onMe && aimed && (
        <div className="l-feed warn l-law-card" data-crime-aimed={aimed.sid}>
          <span>
            <b>{aimed.by}</b> {pt ? "está com uma arma apontada pra você" : "has a gun on you"}
          </span>
          <span>
            <span className="l-key sm">H</span> {pt ? "mãos ao alto" : "hands up"}
          </span>
        </div>
      )}
      {bag && (
        <div className="l-feed gold l-law-card l-crime-bag" data-crime-bag={bag.n}>
          <span className="l-cap">{pt ? "A sacola" : "The bag"}</span>
          <span className="l-law-clock">{fmtMoney(bag.n)}</span>
          <span className="l-errand-bar" style={{ width: 120 }}>
            <i style={{ width: `${Math.round(bagShare(bag) * 100)}%`, background: "#8fd28a" }} />
          </span>
          <span className="l-crime-left">
            {pt ? "no caixa" : "in the till"} {fmtMoney(bag.left)}
          </span>
          <span className={rate < 1 ? "l-crime-far" : "l-crime-near"} data-crime-rate={rate}>
            {rate >= 1
              ? pt
                ? "arma apontada: enche rápido"
                : "gun on them: filling fast"
              : rate > 0
                ? pt
                  ? "aponte a arma: só metade"
                  : "aim at them: half speed"
                : pt
                  ? "arma guardada: ele parou"
                  : "gun away: they've stopped"}
          </span>
          {/* (plan 170 phase 5) the clerk, read: where they are in it, how they seem — and what to watch */}
          {bag.stage && (
            <span data-crime-stage={bag.stage} data-crime-mood={bag.mood}>
              {(TILL_STAGE[bag.stage] ?? TILL_STAGE.hands)[pt ? 1 : 0]} ·{" "}
              {(MOOD[bag.mood ?? "wary"] ?? MOOD.wary)[pt ? 1 : 0]}
            </span>
          )}
          {bag.button && (
            <span className="l-crime-far" data-crime-button>
              {pt ? "A mão dele sumiu sob o balcão — aponte!" : "Their hand's gone under the counter — aim!"}
            </span>
          )}
          {bag.gun && (
            <span className="l-crime-far" data-crime-gun>
              {pt ? "Ele está pegando algo — aponte ou atire!" : "They're reaching for something — aim, or fire!"}
            </span>
          )}
          {(bag.phoning?.length ?? 0) > 0 && (
            <span className="l-crime-far" data-crime-phoning={bag.phoning?.length}>
              {pt ? "Um cliente está ao telefone — aponte pra ele" : "A customer's on the phone — get the gun on them"}
            </span>
          )}
          {bag.safe === 1 && !drill && (
            <span data-crime-safe>
              <span className="l-key sm">B</span>{" "}
              {pt ? "furar o cofre (25 s, barulhento)" : "drill the safe (25 s, loud)"}
            </span>
          )}
          {eta > 0 && (
            <span className="l-crime-left" data-crime-eta={eta}>
              {pt ? `polícia ~${eta}s` : `police ~${eta}s`}
            </span>
          )}
          <span className={far > BAG_REACH * 0.7 ? "l-crime-far" : "l-crime-near"}>
            {far > BAG_REACH * 0.7
              ? pt
                ? "Volte! Fique perto"
                : "Get back! Stay close"
              : pt
                ? "fique perto"
                : "stay close"}
          </span>
        </div>
      )}
    </>
  );
}

const NO_GOODS: readonly { kind: string; n: number; at: number }[] = [];
/** (plan 170 phase 19) how to read whoever's at gunpoint: what the worst of their moods asks of me */
const READ: Record<string, readonly [string, string]> = {
  defiant: ["they're weighing it — press: the gun on them, a shout", "está pesando — pressione: a arma nele, um grito"],
  wary: ["stalling — keep the gun on them", "enrolando — mantenha a arma nele"],
  scared: ["doing as told — keep it steady", "obedecendo — mantenha firme"],
  terrified: ["too scared to think — ease off or they bolt", "apavorado demais — alivie ou ele corre"],
};
const MOOD_ORDER = ["defiant", "terrified", "wary", "scared"];
/** what's hot on me: under the money, red, till the fence cleans it */
export function HotCash() {
  const hot = useHud((s) => s.crime?.hot ?? 0);
  // (plan 170 phase 4: the goods with it — watches, phones, jewellery: counted, the fence prices them)
  // (phase 19: named, kind by kind — "watch ×2 · phone")
  const list = useHud((s) => s.crime?.goods ?? NO_GOODS);
  const goods = list.length;
  if (hot <= 0 && goods <= 0) return null;
  const pt = lang() === "pt";
  const kinds = new Map<string, number>();
  for (const g of list) kinds.set(g.kind, (kinds.get(g.kind) ?? 0) + 1);
  const named = [...kinds].map(([k, n]) => `${GOOD_NAMES[k]?.[pt ? 1 : 0] ?? k}${n > 1 ? ` ×${n}` : ""}`).join(" · ");
  return (
    <div
      className="l-crime-hot"
      data-lamp-hot={hot}
      title={pt ? `${FENCE_AT.name} lava no desmanche` : `${FENCE_AT.name} cleans it at the chop shop`}
    >
      {hot > 0 && (
        <>
          {fmtMoney(hot)} <small>{pt ? "quente" : "hot"}</small>
        </>
      )}
      {goods > 0 && (
        <small data-lamp-goods={goods}>
          {hot > 0 ? " · " : ""}
          {named}
        </small>
      )}
    </div>
  );
}

/** my order's card (top left) and the hotwire's ring (the middle) */
export function LampCrime() {
  const order = useHud((s) => s.crime?.order ?? "");
  const board = useHud((s) => s.crimeBoard);
  const wire = useHud((s) => s.crimeWire);
  const errand = useHud((s) => !!s.transport?.run);
  const w = useWorld();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!order) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [order]);
  const pt = lang() === "pt";
  const o = order ? board?.orders.find((q) => q.id === order) : undefined;
  // (at its wheel: on to the chop shop)
  let driving = false;
  const room = w?.room;
  if (o && room)
    room.state.vehicles?.forEach((v) => {
      if (String(v.obj ?? "") === o.obj && String(v.seats ?? "").split("|")[0] === room.sessionId) driving = true;
    });
  const left = o ? o.until - Date.now() : 0;
  const cond = useHud((s) => s.crime?.cond ?? -1);
  const deliver = useHud((s) => s.crime?.deliver ?? null);
  const track = useHud((s) => s.crime?.track ?? null);
  return (
    <>
      {o && (
        <div
          className="absolute l-glow l-errand"
          style={{ left: 36, top: errand ? 250 : 30, width: 340 }}
          data-lamp-crime-order={o.id}
        >
          <div className="l-cap" data-crime-hot={o.hot ? 1 : 0}>
            {o.hot
              ? pt
                ? "Encomenda quente · Nico"
                : "Hot order · Nico"
              : pt
                ? "Encomenda · Nico"
                : "To order · Nico"}
          </div>
          <div className="l-errand-line">{orderName(o, pt)}</div>
          <div className="l-errand-what">
            {deliver
              ? deliver.stage === "look"
                ? pt
                  ? "Dino está olhando o carro…"
                  : "Dino's looking it over…"
                : pt
                  ? `Dino: ${deliver.pct}% — puxando pro galpão`
                  : `Dino: ${deliver.pct}% — pulling it in`
              : driving
                ? pt
                  ? "Leve ao desmanche, sem um arranhão"
                  : "To the chop shop, not a scratch on it"
                : pt
                  ? `${o.seen ? "É aquele" : "Ache o carro"} · ${orderWhere(o, true)}`
                  : `${o.seen ? "That's the one" : "Find the car"} · ${orderWhere(o, false)}`}
          </div>
          {deliver?.faults?.length ? (
            <div className="l-errand-what" data-crime-faults={deliver.faults.length} style={{ opacity: 0.9 }}>
              {deliver.faults.map((f) => (
                <div key={f.line[0]}>
                  {f.line[pt ? 1 : 0]} — <span style={{ color: "#e0705e" }}>−{fmtMoney(f.n)}</span>
                </div>
              ))}
              {deliver.pay !== undefined && (
                <div style={{ color: "#8fd28a" }}>
                  {pt ? "Dino paga" : "Dino pays"} {fmtMoney(deliver.pay)}
                </div>
              )}
            </div>
          ) : null}
          {track && !track.pulled && (
            <div
              className="l-errand-what"
              style={{ color: "#e0705e" }}
              data-crime-track={track.pulling ? "pulling" : "in"}
            >
              {track.pulling
                ? pt
                  ? "Arrancando o rastreador…"
                  : "Pulling the tracker…"
                : pt
                  ? `Rastreador: pare e aperte B · ${clock(track.until - Date.now())}`
                  : `Tracker: stop and press B · ${clock(track.until - Date.now())}`}
            </div>
          )}
          <div className="l-errand-row">
            <span className={left < 60_000 ? "late" : left < 180_000 ? "soon" : ""} data-crime-clock="">
              {clock(left)}
            </span>
            {cond >= 0 && (
              <span
                className="l-errand-dmg"
                style={{ color: cond < 0.33 ? "#e0705e" : cond < 0.75 ? "#f3d27a" : "#8fd28a" }}
                data-crime-cond={Math.round(cond * 100)}
              >
                {pt ? "estado" : "condition"} {Math.round(cond * 100)}%
              </span>
            )}
            <span className="l-errand-dmg" style={{ color: "#8fd28a" }}>
              {cond >= 0
                ? cond < 0.33
                  ? pt
                    ? "sucata: só o peso"
                    : "scrap: its weight only"
                  : `${pt ? "paga" : "pays"} ${fmtMoney(Math.round(o.pay * cond))}`
                : `${pt ? "até" : "up to"} ${fmtMoney(o.pay)}`}
            </span>
          </div>
        </div>
      )}
      {wire !== null && <WireCardView wire={wire} pt={pt} />}
    </>
  );
}

// (plan 170 phase 8) under the dash: the four wires (1–4: two touched together — a spark, or the dash lamp), then the
// starter's wire tapped (F) on each cough; the immobiliser's blink to wait out, a flood to sit through
const WIRES = ["#c8423a", "#e3c341", "#4f9d5a", "#3f74c9"] as const;
function WireCardView({ wire, pt }: { wire: WireCard; pt: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 60);
    return () => clearInterval(id);
  }, []);
  const now = performance.now();
  const spark = now - wire.sparkAt < 260;
  const cough = now - wire.coughAt < 300;
  const found = wire.stage !== "find";
  const blinkOn = wire.stage === "blink" && Math.floor(now / 220) % 2 === 0;
  const line =
    wire.stage === "find"
      ? pt
        ? "encoste dois fios"
        : "touch two wires together"
      : wire.stage === "blink"
        ? pt
          ? "imobilizador — espere apagar"
          : "immobiliser — wait it out"
        : wire.stage === "flood"
          ? pt
            ? "afogou — espere"
            : "flooded — wait"
          : wire.stage === "done"
            ? pt
              ? "pegou"
              : "it caught"
            : pt
              ? "toque o fio do arranque quando tossir"
              : "tap the starter wire as it coughs";
  return (
    <div
      className="absolute l-crime-wire"
      data-crime-wire={wire.stage}
      data-crime-wire-taps={wire.taps}
      style={{ transform: cough ? "translateX(-50%) translateY(2px)" : undefined }}
    >
      <svg viewBox="0 0 150 64" width="150" height="64">
        <title>{pt ? "Ligação direta" : "Hotwire"}</title>
        <rect x="1" y="1" width="148" height="62" rx="8" fill="rgba(10,9,8,.72)" stroke="rgba(255,255,255,.18)" />
        {WIRES.map((col, i) => {
          const held = wire.sel.includes(i);
          return (
            <g key={col} transform={`translate(${16 + i * 24} 0)`}>
              <path
                d={`M0 6 C ${held ? 10 : -4} 22, ${held ? -8 : 4} 34, ${held ? 6 : 0} ${held ? 40 : 46}`}
                stroke={col}
                strokeWidth={held ? 5 : 4}
                fill="none"
                strokeLinecap="round"
                opacity={found && !held ? 0.35 : 1}
              />
              <text x="0" y="60" textAnchor="middle" fill="#efe9dc" fontSize="9" opacity={found ? 0.3 : 0.85}>
                {i + 1}
              </text>
            </g>
          );
        })}
        {spark && <circle cx="52" cy="40" r="9" fill="#fff6c8" opacity="0.9" />}
        {/* the dash lamp, the immobiliser's LED, the coughs tapped */}
        <circle cx="116" cy="16" r="6" fill={found ? "#f3d27a" : "#3a352c"} />
        <circle cx="134" cy="16" r="3.5" fill={blinkOn ? "#ff5a4a" : "#3a2420"} />
        {Array.from({ length: wire.need }, (_, i) => (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: taps are only a count
            key={i}
            x={108 + i * 12}
            y="34"
            width="9"
            height="14"
            rx="2"
            fill={i < wire.taps ? "#8fd28a" : cough && i === wire.taps ? "#f3d27a" : "rgba(255,255,255,.16)"}
          />
        ))}
      </svg>
      <span>
        <span className="l-key sm">{found ? "F" : "1–4"}</span> {line}
      </span>
    </div>
  );
}
