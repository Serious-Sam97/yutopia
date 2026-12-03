"use client";

import { JOBS, rankOf } from "@yutopia/shared/jobs";
import { useEffect, useRef, useState } from "react";
import { lang } from "@/lib/i18n";
import * as sound from "@/world/crime-sound";
import { pickSpec } from "@/world/crime-math";
import { type Lock, newLock, room, stepLock } from "@/world/lockpick";
import { hud, lampFeed, useHud } from "@/world/store";
import { useWorld } from "./ctx";

// (plan 147 F6a) The lockpick on a car of the contact's list (opened by crime:locked; objectId: the car's): Skyrim's and
// Fallout's — the pick turned across the keyhole with the mouse (or A/D, ←/→), the lock turned while Space, W or the
// button's held; in the sweet spot it turns all the way and the pin sets, off it the lock stops short and the pick
// shakes till it snaps. All the pins set: the server's told (crime:pick) and I try the door again as I did. The pins
// and the spot's width by my criminal rank (shared crime.ts PICK). The rules: world/lockpick.ts. Desktop only.
// (plan 153 phase 4) Drawn as a lock: the brass plug face-on, its pin stacks in a cut-away over it (the set ones up at
// the shear line, the one being worked lifting as the pick nears its spot), a hook pick in the keyway, an L tension
// wrench at its foot turning with the plug; its sounds (a pin's click, the strain's creak, the snap, the plug turning).
// Out of picks: the server's told (F3a: the car's alarm); given up (Esc): only that I'm not knelt there any more.

const KEYS_PICK: Record<string, number> = { KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 };
const KEYS_TURN = new Set(["Space", "KeyW", "ArrowUp"]);

export function LockpickPanel({ objectId }: { objectId: string }) {
  const w = useWorld();
  const xp = useHud((s) => s.jobs.find((j) => j.job === "criminal")?.xp ?? 0);
  const rank = rankOf(xp);
  const lock = useRef<Lock | null>(null);
  lock.current ??= (() => {
    const { pins, sweet } = pickSpec(rank);
    return newLock(pins, sweet);
  })();
  const box = useRef<SVGSVGElement>(null);
  const input = useRef({ pick: 0.5, turn: false, mouse: false, dir: 0 });
  const [, draw] = useState(0);
  const liftNow = useRef(0);
  const pt = lang() === "pt";
  const close = () => hud.set({ panel: { kind: null } });

  useEffect(() => {
    const I = input.current;
    const keys = new Set<string>();
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === "keydown";
      if (down && e.key === "Escape") {
        e.preventDefault();
        hud.set({ panel: { kind: null } });
        return;
      }
      if (!(e.code in KEYS_PICK) && !KEYS_TURN.has(e.code)) return;
      e.preventDefault();
      if (down) keys.add(e.code);
      else keys.delete(e.code);
      I.dir = Object.entries(KEYS_PICK).reduce((a, [k, v]) => a + (keys.has(k) ? v : 0), 0);
      I.turn = I.mouse || [...KEYS_TURN].some((k) => keys.has(k));
    };
    const onMove = (e: MouseEvent) => {
      const r = box.current?.getBoundingClientRect();
      if (!r || r.width <= 0) return;
      I.pick = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    };
    const onButton = (e: MouseEvent) => {
      if (e.button !== 0) return;
      I.mouse = e.type === "mousedown";
      I.turn = I.mouse || [...KEYS_TURN].some((k) => keys.has(k));
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mousedown", onButton);
    window.addEventListener("mouseup", onButton);
    let raf = 0;
    let ended = false;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const L = lock.current;
      if (!L) return;
      if (I.dir) I.pick = Math.max(0, Math.min(1, I.pick + I.dir * 0.55 * dt));
      const ev = stepLock(L, I.pick, I.turn, dt);
      // (the pick's strain heard as it grows; the pin's lift eased toward where the pick has it)
      sound.strain(I.turn ? L.strain : 0);
      const lift = I.turn ? room(L) * L.turn : room(L) * 0.25;
      liftNow.current += (lift - liftNow.current) * (1 - Math.exp(-dt * 14));
      if (ev === "set") sound.pinSet();
      else if (ev === "snap") {
        sound.snap();
        lampFeed(pt ? `A gazua quebrou — restam ${L.picks}` : `The pick snapped — ${L.picks} left`, "warn");
      } else if (ev === "won") {
        ended = true;
        sound.strainOff();
        sound.turn();
        cancelAnimationFrame(raf);
        w?.send("crime:pick", { id: objectId });
        hud.set({ panel: { kind: null } });
        // (in again, the way I tried it — the server has it picked first: the messages go in order)
        if (!w?.cars?.enterAgain(objectId)) lampFeed(pt ? "Destrancado. Entre no carro." : "Unlocked. Get in.", "gold");
        return;
      } else if (ev === "lost") {
        ended = true;
        sound.strainOff();
        sound.snap();
        cancelAnimationFrame(raf);
        // (F3a: the last pick broken in the lock — the car's alarm goes off, the server's)
        w?.send("crime:pickfail", { id: objectId });
        lampFeed(pt ? "Sem gazuas. Tente de novo." : "Out of picks. Try again.", "warn");
        hud.set({ panel: { kind: null } });
        return;
      }
      draw((n) => n + 1);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      sound.strainOff();
      // (closed any other way — Esc, the button, another panel: given up, up off the knee)
      if (!ended) w?.send("crime:pickfail", { id: objectId, gaveUp: true });
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mousedown", onButton);
      window.removeEventListener("mouseup", onButton);
    };
  }, [objectId, w, pt]);

  const L = lock.current;
  const t = performance.now() / 1000;
  // the pick across the keyhole (−80° one side, +80° the other), shaking as it strains
  const shake = L.strain * 4 * Math.sin(t * 70) + (input.current.turn && room(L) < 1 ? Math.sin(t * 43) * 0.7 : 0);
  const pickDeg = (L.pick - 0.5) * 160 + shake;
  const lockDeg = L.turn * 90;
  const rankName = JOBS.criminal.ranks[rank - 1]?.[pt ? 1 : 0] ?? "";
  const lift = liftNow.current;
  // the pin stacks over the plug: as many chambers as pins, the set ones up at the shear line
  const n = L.pins;
  const gap = 34;
  const x0 = -((n - 1) * gap) / 2;
  return (
    <div
      className="pointer-events-auto absolute inset-0 flex items-center justify-center"
      style={{ background: "radial-gradient(circle at 50% 46%, rgba(20,16,10,.62), rgba(4,4,5,.9))" }}
      data-lockpick={objectId}
      data-lockpick-set={L.set}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, color: "#efe9dc" }}>
        <div
          style={{ font: "400 13px/1 var(--f-mono, monospace)", letterSpacing: "0.22em", textTransform: "uppercase" }}
          data-lockpick-pins={L.pins}
        >
          {pt ? "Gazua" : "Lockpick"} · {rankName} · {L.set}/{L.pins}
        </div>
        <svg ref={box} viewBox="-160 -180 320 360" width={380} height={428} style={{ cursor: "ew-resize" }}>
          <title>{pt ? "A fechadura" : "The lock"}</title>
          <defs>
            <radialGradient id="lp-brass" cx="40%" cy="35%" r="75%">
              <stop offset="0" stopColor="#f1d48a" />
              <stop offset="0.55" stopColor="#c39a45" />
              <stop offset="1" stopColor="#6e5120" />
            </radialGradient>
            <linearGradient id="lp-steel" x1="0" x2="1">
              <stop offset="0" stopColor="#8d949b" />
              <stop offset="0.5" stopColor="#e4e8ec" />
              <stop offset="1" stopColor="#6f767d" />
            </linearGradient>
            <linearGradient id="lp-housing" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3b3833" />
              <stop offset="1" stopColor="#24221f" />
            </linearGradient>
          </defs>
          {/* the pin housing, cut away: each chamber a spring, a driver pin, a key pin */}
          <rect x={x0 - 26} y={-172} width={(n - 1) * gap + 52} height={104} rx={8} fill="url(#lp-housing)" />
          <line
            x1={x0 - 26}
            x2={x0 + (n - 1) * gap + 26}
            y1={-96}
            y2={-96}
            stroke="#f3d27a"
            strokeOpacity={0.35}
            strokeDasharray="4 4"
          />
          {Array.from({ length: n }, (_, i) => {
            const set = i < L.set;
            const now = i === L.set && L.state === "picking";
            // (a set pin up at the shear line; the one worked lifts with the pick's room, bobbing when it's near)
            const up = set ? 26 : now ? lift * 26 + Math.sin(t * 30) * L.strain * 2 : 0;
            const cx = x0 + i * gap;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: pins are only a count
              <g key={i} transform={`translate(${cx} 0)`}>
                <rect x={-9} y={-166} width={18} height={92} rx={3} fill="#151412" />
                {/* the spring, squeezed as the pins go up */}
                <path
                  d={`M0 -164 ${Array.from({ length: 6 }, (_, k) => `L${k % 2 ? 6 : -6} ${-164 + ((k + 1) * (30 - up * 0.6)) / 6}`).join(" ")}`}
                  stroke="#9aa0a6"
                  strokeWidth={1.6}
                  fill="none"
                />
                <rect x={-7} y={-133 - up * 0.6} width={14} height={36} rx={2} fill="url(#lp-steel)" />
                <rect
                  x={-7}
                  y={-96 - up}
                  width={14}
                  height={28}
                  rx={3}
                  fill={set ? "#f3d27a" : "url(#lp-brass)"}
                  stroke={now ? "#fff3c4" : "none"}
                  strokeWidth={now ? 1.5 : 0}
                  style={{ filter: set ? "drop-shadow(0 0 5px rgba(243,210,122,.7))" : undefined }}
                />
              </g>
            );
          })}
          {/* the plug face-on, turning as it gives: brass, its rim, the keyway */}
          <g transform={`translate(0 58) rotate(${lockDeg})`}>
            <circle r={104} fill="#2a2621" stroke="#16130f" strokeWidth={4} />
            <circle r={88} fill="url(#lp-brass)" stroke="#5c4418" strokeWidth={2} />
            <circle r={70} fill="none" stroke="#8a6a2c" strokeOpacity={0.5} strokeWidth={1} />
            <path d="M-6 -40 Q0 -46 6 -40 L6 -8 L12 4 L6 16 L6 40 L-6 40 L-6 14 L-12 2 L-6 -10 Z" fill="#0b0a08" />
            {/* the L tension wrench, in the keyway's foot, its arm out to the side */}
            <rect x={-3} y={26} width={6} height={22} fill="url(#lp-steel)" />
            <rect x={-3} y={44} width={78} height={6} rx={1} fill="url(#lp-steel)" />
          </g>
          {/* the hook pick, in at the keyway's top: its handle out to the edge, the hook up at the pins */}
          <g transform={`translate(0 38) rotate(${pickDeg})`}>
            <rect
              x={-2}
              y={-12}
              width={4}
              height={160}
              rx={2}
              fill="url(#lp-steel)"
              stroke="#33373b"
              strokeWidth={0.6}
            />
            <path d="M-2 -12 Q-2 -26 8 -28 L9 -24 Q2 -22 2 -12 Z" fill="#d8dde2" stroke="#33373b" strokeWidth={0.6} />
            <rect x={-5} y={118} width={10} height={44} rx={4} fill="#2b2b2e" />
          </g>
        </svg>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {Array.from({ length: 3 }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: picks are only a count
              key={i}
              style={{
                width: 26,
                height: 5,
                background: i < L.picks ? "#c9ced3" : "rgba(239,233,220,.15)",
              }}
            />
          ))}
          <span style={{ fontSize: 13, opacity: 0.75, marginLeft: 6 }}>{pt ? "gazuas" : "picks"}</span>
        </div>
        <div style={{ fontSize: 14, opacity: 0.85, textAlign: "center", lineHeight: 1.6 }}>
          {pt
            ? "Mouse ou A/D: a gazua · segure Espaço, W ou o botão: girar"
            : "Mouse or A/D: the pick · hold Space, W or the button: turn"}
          <br />
          <button type="button" className="ghost-btn" onClick={close} style={{ marginTop: 6 }}>
            Esc · {pt ? "desistir" : "give up"}
          </button>
        </div>
      </div>
    </div>
  );
}
