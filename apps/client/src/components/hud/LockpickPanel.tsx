"use client";

import { JOBS, rankOf } from "@yutopia/shared/jobs";
import { useEffect, useRef, useState } from "react";
import { lang } from "@/lib/i18n";
import { mixer } from "@/world/audio";
import { pickSpec } from "@/world/crime-math";
import { type Lock, newLock, room, stepLock } from "@/world/lockpick";
import { hud, lampFeed, useHud } from "@/world/store";
import { useWorld } from "./ctx";

// (plan 147 F6a) The lockpick on a car of the contact's list (opened by crime:locked; objectId: the car's): Skyrim's and
// Fallout's — the pick turned across the keyhole with the mouse (or A/D, ←/→), the lock turned while Space, W or the
// button's held; in the sweet spot it turns all the way and the pin sets, off it the lock stops short and the pick
// shakes till it snaps. All the pins set: the server's told (crime:pick) and I try the door again as I did. The pins
// and the spot's width by my criminal rank (shared crime.ts PICK). The rules: world/lockpick.ts. Desktop only.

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
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const L = lock.current;
      if (!L) return;
      if (I.dir) I.pick = Math.max(0, Math.min(1, I.pick + I.dir * 0.55 * dt));
      const ev = stepLock(L, I.pick, I.turn, dt);
      if (ev === "set") mixer.blip("click");
      else if (ev === "snap") {
        mixer.blip("tape");
        lampFeed(pt ? `A gazua quebrou — restam ${L.picks}` : `The pick snapped — ${L.picks} left`, "warn");
      } else if (ev === "won") {
        mixer.blip("pop");
        cancelAnimationFrame(raf);
        w?.send("crime:pick", { id: objectId });
        hud.set({ panel: { kind: null } });
        // (in again, the way I tried it — the server has it picked first: the messages go in order)
        if (!w?.cars?.enterAgain(objectId)) lampFeed(pt ? "Destrancado. Entre no carro." : "Unlocked. Get in.", "gold");
        return;
      } else if (ev === "lost") {
        cancelAnimationFrame(raf);
        lampFeed(pt ? "Sem gazuas. Tente de novo." : "Out of picks. Try again.", "warn");
        hud.set({ panel: { kind: null } });
        return;
      }
      draw((n) => n + 1);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mousedown", onButton);
      window.removeEventListener("mouseup", onButton);
    };
  }, [objectId, w, pt]);

  const L = lock.current;
  const t = performance.now() / 1000;
  // the pick across the top of the keyhole (−90° one side, +90° the other), shaking as it strains
  const shake = L.strain * 5 * Math.sin(t * 70) + (input.current.turn && room(L) < 1 ? Math.sin(t * 43) * 0.8 : 0);
  const pickDeg = (L.pick - 0.5) * 180 + shake;
  const lockDeg = L.turn * 90;
  const rankName = JOBS.criminal.ranks[rank - 1]?.[pt ? 1 : 0] ?? "";
  return (
    <div
      className="pointer-events-auto absolute inset-0 flex items-center justify-center"
      style={{ background: "rgba(6,7,8,.72)" }}
      data-lockpick={objectId}
      data-lockpick-set={L.set}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, color: "#efe9dc" }}>
        <div
          style={{ font: "400 13px/1 var(--f-mono, monospace)", letterSpacing: "0.22em", textTransform: "uppercase" }}
        >
          {pt ? "Gazua" : "Lockpick"} · {rankName}
        </div>
        <div style={{ display: "flex", gap: 10 }} data-lockpick-pins={L.pins}>
          {Array.from({ length: L.pins }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: pins are only a count
              key={i}
              style={{
                width: 14,
                height: 26,
                borderRadius: 3,
                background: i < L.set ? "#f3d27a" : "rgba(239,233,220,.16)",
                boxShadow: i < L.set ? "0 0 10px rgba(243,210,122,.6)" : "none",
              }}
            />
          ))}
        </div>
        <svg ref={box} viewBox="-150 -150 300 300" width={360} height={360} style={{ cursor: "ew-resize" }}>
          <title>{pt ? "A fechadura" : "The lock"}</title>
          {/* the lock's face, turning as it gives */}
          <g transform={`rotate(${lockDeg})`}>
            <circle r={118} fill="#2b2723" stroke="#8a7650" strokeWidth={6} />
            <circle r={96} fill="#1d1a17" stroke="#5c4f38" strokeWidth={2} />
            <circle cy={-14} r={16} fill="#050505" />
            <path d="M-8 -6 L8 -6 L14 40 L-14 40 Z" fill="#050505" />
          </g>
          {/* the tension wrench, at the keyhole's foot, turned with the lock */}
          <g transform={`rotate(${lockDeg})`}>
            <rect x={-3} y={30} width={6} height={100} fill="#9aa0a6" />
          </g>
          {/* the pick */}
          <g transform={`rotate(${pickDeg})`}>
            <rect x={-2.5} y={-148} width={5} height={136} rx={2} fill="#c9ced3" stroke="#3a3d40" strokeWidth={1} />
            <rect x={-2.5} y={-20} width={10} height={4} fill="#c9ced3" />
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
