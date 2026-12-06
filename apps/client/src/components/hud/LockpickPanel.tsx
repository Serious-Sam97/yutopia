"use client";

import { LOCK, type LockFeel } from "@yutopia/shared/lock";
import { useEffect, useRef, useState } from "react";
import { lang } from "@/lib/i18n";
import * as sound from "@/world/crime-sound";
import { hud, lampFeed, useHud } from "@/world/store";
import { useWorld } from "./ctx";

// (plan 170 phase 7, F4a) The lock of a car on my order, picked as a pin tumbler is (opened by crime:locked; objectId:
// the car's). The lock is the server's (shared lock.ts, features/crime.ts): this only sends where my pick is, how far
// it's lifted and the tension I hold, and is told what the hand would feel — never a pin's height, never the order. So
// nothing here shows them: the lock's a closed housing, the pick and the tension key are mine to see, and the rest is
// sound, a shake of the panel, the plug's hair of a turn as pins set, and a word for what was felt.
//   the pick: mouse or A/D from pin to pin · lifted while Space or the button's held
//   the tension key: W more, S less (the wheel too) — it stays where it's put
// Too light and what's set drops; too heavy and everything binds (forced, the pick bends: one of the set gone). A
// deeper click and nothing moving after is a security pin's false set: ease the tension with the pick on it.
// The other ways in, from here: B — the gun's butt through the window (loud, the alarm, the car worth less);
// J — the slim jim (old cars, at rank 3). Esc: given up, up off the knee. Desktop only.

const FELT: Record<LockFeel, readonly [string, string]> = {
  loose: ["springy", "solto"],
  bind: ["stiff", "preso"],
  click: ["a click — set", "um clique — assentou"],
  false: ["a deeper click… and nothing moves", "um clique mais fundo… e nada se mexe"],
  over: ["too far — it's past", "longe demais — passou"],
  drop: ["a pin dropped", "um pino caiu"],
  bent: ["the pick bent", "a gazua entortou"],
  open: ["it turns", "girou"],
};
const LIFT_RATE = 0.5;
const FALL_RATE = 3;
const TENSION_RATE = 0.45;

export function LockpickPanel({ objectId }: { objectId: string }) {
  const w = useWorld();
  const told = useHud((s) => (s.lockFeel?.id === objectId ? s.lockFeel : null));
  const slim = useHud((s) => s.crime?.slim ?? null);
  const picked = useHud((s) => s.crime?.picked.includes(objectId) ?? false);
  const gun = !!w?.room?.state.players.get(w.room.sessionId)?.gun;
  const I = useRef({ pin: 0, lift: 0, tension: 0, lifting: false, mouse: false, dir: 0, tdir: 0 });
  const box = useRef<SVGSVGElement>(null);
  const [, draw] = useState(0);
  const felt = useRef<{ f: LockFeel; at: number } | null>(null);
  const shake = useRef(0);
  const ended = useRef(false);
  const pins = told?.pins ?? 4;
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const out = (told?.picks ?? LOCK.picks) <= 0;
  const pt = lang() === "pt";

  // what was felt: heard, shaken, worded
  const seq = told?.seq ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: by the count alone — each telling once
  useEffect(() => {
    if (!told) return;
    for (const f of told.feel) {
      felt.current = { f, at: performance.now() };
      if (f === "click") sound.pinSet();
      else if (f === "false") sound.falseSet();
      else if (f === "over" || f === "drop") sound.pinDrop();
      else if (f === "bent") sound.snap();
      else if (f === "open") sound.turn();
      else sound.pinFeel(f === "bind");
      if (f !== "loose") shake.current = f === "bind" ? 0.35 : 1;
    }
    if (told.done === "open") {
      ended.current = true;
      hud.set({ panel: { kind: null } });
      if (!w?.cars?.enterAgain(objectId)) lampFeed(pt ? "Destrancado. Entre no carro." : "Unlocked. Get in.", "gold");
    } else if (told.done === "out") {
      ended.current = true;
      hud.set({ panel: { kind: null } });
    }
  }, [seq]);
  // (the slim jim's found the rod, or the window's gone: in, the way I tried it)
  useEffect(() => {
    if (!picked || ended.current) return;
    ended.current = true;
    hud.set({ panel: { kind: null } });
    w?.cars?.enterAgain(objectId);
  }, [picked, objectId, w]);

  useEffect(() => {
    const S = I.current;
    const keys = new Set<string>();
    const read = () => {
      S.dir =
        (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
      S.tdir = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
      S.lifting = S.mouse || keys.has("Space");
    };
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === "keydown";
      if (down && e.key === "Escape") {
        e.preventDefault();
        hud.set({ panel: { kind: null } });
        return;
      }
      if (down && !e.repeat && e.code === "KeyB") {
        e.preventDefault();
        w?.send("crime:window", { id: objectId });
        ended.current = true;
        hud.set({ panel: { kind: null } });
        // (the server has it open first — the messages go in order)
        w?.cars?.enterAgain(objectId);
        return;
      }
      if (down && !e.repeat && e.code === "KeyJ") {
        e.preventDefault();
        w?.send("crime:slim", { id: objectId });
        return;
      }
      if (!/^(Key[ADWS]|Arrow(Left|Right|Up|Down)|Space)$/.test(e.code)) return;
      e.preventDefault();
      if (down) keys.add(e.code);
      else keys.delete(e.code);
      read();
    };
    const onMove = (e: MouseEvent) => {
      const r = box.current?.getBoundingClientRect();
      if (!r || r.width <= 0) return;
      const k = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      // (the pins lie across the middle three fifths of the picture; the first is the deepest, at the left)
      S.pin = Math.max(0, Math.min(pinsRef.current - 1, ((k - 0.2) / 0.6) * (pinsRef.current - 1)));
    };
    const onButton = (e: MouseEvent) => {
      if (e.button !== 0) return;
      S.mouse = e.type === "mousedown";
      read();
    };
    const onWheel = (e: WheelEvent) => {
      S.tension = Math.max(0, Math.min(1, S.tension - Math.sign(e.deltaY) * 0.03));
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mousedown", onButton);
    window.addEventListener("mouseup", onButton);
    window.addEventListener("wheel", onWheel, { passive: true });
    let raf = 0;
    let last = performance.now();
    let sentAt = 0;
    let sent = "";
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const n = pinsRef.current;
      if (S.dir) S.pin = Math.max(0, Math.min(n - 1, S.pin + S.dir * 3.2 * dt));
      if (S.tdir) S.tension = Math.max(0, Math.min(1, S.tension + S.tdir * TENSION_RATE * dt));
      S.lift = Math.max(0, Math.min(1, S.lift + (S.lifting ? LIFT_RATE : -FALL_RATE) * dt));
      shake.current = Math.max(0, shake.current - dt * 4);
      // (told to the server twenty times a second while anything moves; a slow beat else — what's set may drop)
      const pin = Math.round(S.pin);
      const key = `${pin}:${S.lift.toFixed(2)}:${S.tension.toFixed(2)}`;
      if ((key !== sent && now - sentAt >= 50) || now - sentAt >= 300) {
        sent = key;
        sentAt = now;
        w?.send("crime:lock", { pin, lift: Number(S.lift.toFixed(3)), tension: Number(S.tension.toFixed(3)) });
      }
      draw((k) => k + 1);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      // (closed any way but the lock's own: given up, up off the knee)
      if (!ended.current) w?.send("crime:pickfail", { id: objectId, gaveUp: true });
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mousedown", onButton);
      window.removeEventListener("mouseup", onButton);
      window.removeEventListener("wheel", onWheel);
    };
  }, [objectId, w]);

  const S = I.current;
  const now = performance.now();
  const t = now / 1000;
  const sh = shake.current;
  const dx = Math.sin(t * 90) * sh * 3;
  const dy = Math.cos(t * 70) * sh * 2;
  const gap = 34;
  const x0 = -((pins - 1) * gap) / 2;
  const px = x0 + Math.round(S.pin) * gap;
  const turn = told?.turn ?? 0;
  const f = felt.current && now - felt.current.at < 1600 ? felt.current : null;
  const band = S.tension < LOCK.light ? 0 : S.tension <= LOCK.ease ? 1 : S.tension <= LOCK.heavy ? 2 : 3;
  const bandName = (
    [
      ["slack", "frouxa"],
      ["eased", "aliviada"],
      ["firm", "firme"],
      ["heavy", "pesada"],
    ] as const
  )[band][pt ? 1 : 0];
  const slimK = slim ? Math.max(0, Math.min(1, 1 - (slim.until - Date.now()) / Math.max(1, slim.ms))) : 0;
  return (
    <div
      className="pointer-events-auto absolute inset-0 flex items-center justify-center"
      style={{ background: "radial-gradient(circle at 50% 46%, rgba(20,16,10,.62), rgba(4,4,5,.9))" }}
      data-lockpick={objectId}
      data-lockpick-pins={pins}
      data-lockpick-turn={turn.toFixed(2)}
      data-lockpick-felt={f?.f ?? ""}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, color: "#efe9dc" }}>
        <div
          style={{ font: "400 13px/1 var(--f-mono, monospace)", letterSpacing: "0.22em", textTransform: "uppercase" }}
        >
          {pt ? "A fechadura" : "The lock"} · {pins} {pt ? "pinos" : "pins"}
        </div>
        <svg
          ref={box}
          viewBox="-190 -150 380 300"
          width={456}
          height={360}
          style={{ cursor: "ew-resize", transform: `translate(${dx}px, ${dy}px)` }}
        >
          <title>{pt ? "A fechadura" : "The lock"}</title>
          <defs>
            <radialGradient id="lk-brass" cx="40%" cy="35%" r="75%">
              <stop offset="0" stopColor="#f1d48a" />
              <stop offset="0.55" stopColor="#c39a45" />
              <stop offset="1" stopColor="#6e5120" />
            </radialGradient>
            <linearGradient id="lk-steel" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e4e8ec" />
              <stop offset="1" stopColor="#6f767d" />
            </linearGradient>
            <linearGradient id="lk-housing" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#4a463f" />
              <stop offset="1" stopColor="#24221f" />
            </linearGradient>
          </defs>
          {/* the lock from the side, closed: its housing, a blind cap over each pin's chamber, the keyway under */}
          <rect x={x0 - 34} y={-120} width={(pins - 1) * gap + 68} height={96} rx={10} fill="url(#lk-housing)" />
          {Array.from({ length: pins }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: chambers are only a count
            <g key={i} transform={`translate(${x0 + i * gap} 0)`}>
              <rect x={-9} y={-112} width={18} height={80} rx={4} fill="#1b1917" />
              <circle cy={-104} r={5} fill="#5d574c" />
              <line x1={-3} x2={3} y1={-104} y2={-104} stroke="#24221f" strokeWidth={1.4} />
            </g>
          ))}
          <rect x={x0 - 34} y={-24} width={(pins - 1) * gap + 68} height={44} rx={6} fill="url(#lk-brass)" />
          <rect x={x0 - 30} y={-18} width={(pins - 1) * gap + 80} height={30} rx={3} fill="#0b0a08" />
          {/* the plug's face at the mouth, a hair round for each pin set (a hair more at a false set) */}
          <g transform={`translate(${x0 + (pins - 1) * gap + 62} -2) rotate(${turn * 14})`}>
            <circle r={30} fill="url(#lk-brass)" stroke="#5c4418" strokeWidth={2} />
            <rect x={-3} y={-17} width={6} height={34} rx={2} fill="#0b0a08" />
            <line x1={0} x2={0} y1={-29} y2={-22} stroke="#3a2a0c" strokeWidth={2} />
          </g>
          <line
            x1={x0 + (pins - 1) * gap + 62}
            x2={x0 + (pins - 1) * gap + 62}
            y1={-40}
            y2={-34}
            stroke="#efe9dc"
            strokeOpacity={0.5}
            strokeWidth={1.5}
          />
          {/* my pick: in along the keyway, its hook under a pin, lifted */}
          <g transform={`translate(${px} ${6 - S.lift * 20})`}>
            <path d="M-4 0 Q-4 -12 4 -13 L5 -9 Q0 -8 0 0 Z" fill="#e4e8ec" stroke="#33373b" strokeWidth={0.6} />
            <rect x={-2} y={-2} width={200 - px} height={4} rx={2} fill="url(#lk-steel)" />
          </g>
          {/* my tension key at the keyway's foot: its arm down further the harder it's held */}
          <g transform={`translate(${x0 + (pins - 1) * gap + 30} 12) rotate(${S.tension * 38})`}>
            <rect x={-2} y={-2} width={6} height={10} fill="url(#lk-steel)" />
            <rect x={-2} y={6} width={124} height={5} rx={1} fill="url(#lk-steel)" />
          </g>
          <text x={x0 + (pins - 1) * gap + 150} y={78} textAnchor="end" fill="#efe9dc" fillOpacity={0.6} fontSize={11}>
            {pt ? "tensão" : "tension"}: {bandName}
          </text>
          {/* what the hand felt */}
          <text
            x={0}
            y={122}
            textAnchor="middle"
            fill={f?.f === "click" || f?.f === "open" ? "#f3d27a" : "#efe9dc"}
            fillOpacity={f ? Math.max(0, 1 - (now - f.at) / 1600) : 0}
            fontSize={17}
            fontStyle="italic"
          >
            {f ? FELT[f.f][pt ? 1 : 0] : ""}
          </text>
          {slim ? (
            <g>
              <rect x={-90} y={54} width={180} height={6} rx={3} fill="rgba(239,233,220,.15)" />
              <rect x={-90} y={54} width={180 * slimK} height={6} rx={3} fill="#f3d27a" />
              <text x={0} y={46} textAnchor="middle" fill="#efe9dc" fontSize={13}>
                {pt ? "Fisgando a haste…" : "Feeling for the rod…"}
              </text>
            </g>
          ) : null}
        </svg>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }} data-lockpick-picks={told?.picks ?? LOCK.picks}>
          {Array.from({ length: LOCK.picks }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: picks are only a count
              key={i}
              style={{
                width: 26,
                height: 5,
                background: i < (told?.picks ?? LOCK.picks) ? "#c9ced3" : "rgba(239,233,220,.15)",
              }}
            />
          ))}
          <span style={{ fontSize: 13, opacity: 0.75, marginLeft: 6 }}>
            {out
              ? pt
                ? "sem gazuas — o Nico tem outro jogo"
                : "no picks — Nico has another set"
              : pt
                ? "gazuas"
                : "picks"}
          </span>
        </div>
        <div style={{ fontSize: 14, opacity: 0.85, textAlign: "center", lineHeight: 1.6 }}>
          {pt
            ? "Mouse ou A/D: a gazua · segure Espaço ou o botão: levantar · W/S: a tensão"
            : "Mouse or A/D: the pick · hold Space or the button: lift · W/S: the tension"}
          <br />
          <span style={{ opacity: 0.8 }}>
            {gun
              ? pt
                ? "B: a coronha no vidro (barulho, alarme, o carro vale menos)"
                : "B: the butt through the window (loud, the alarm, the car's worth less)"
              : pt
                ? "Com uma arma na mão: B quebra o vidro"
                : "With a gun out: B breaks the window"}
            {told?.slim ? (pt ? " · J: a régua (silenciosa)" : " · J: the slim jim (quiet)") : ""}
          </span>
          <br />
          <button
            type="button"
            className="ghost-btn"
            onClick={() => hud.set({ panel: { kind: null } })}
            style={{ marginTop: 6 }}
          >
            Esc · {pt ? "desistir" : "give up"}
          </button>
        </div>
      </div>
    </div>
  );
}
