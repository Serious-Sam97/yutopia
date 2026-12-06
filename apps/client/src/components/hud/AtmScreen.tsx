"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect } from "react";
import { atmNear } from "@/world/jobs-near";
import { jobSound } from "@/world/jobs-sound";
import { hud } from "@/world/store";
import { AtmMoves, useAtm } from "./AtmMoves";
import { useWorld } from "./ctx";

// (docs/plan/150-jobs-core-quality.md, phase 5 — F2a) The cash machine's own screen, at the machine: facing it, its
// green screen up close — take out (the usual sums, or typed on its keypad), put in, the balance —, each key's beep,
// and the notes counted out of its mouth (the dispenser's whirr) when the bank says so. Walking off, Esc or Exit:
// closed. (plan 173) Its moves are AtmMoves — the same the phone's Bank shows at an ATM.

export function AtmScreen({ objectId }: { objectId: string }) {
  const w = useWorld();
  const a = useAtm();
  const { tt, typed, step } = a;
  const close = () => hud.set({ panel: { kind: null } });
  const { key } = a;

  // (walked off from the machine: closed)
  useEffect(() => {
    const id = setInterval(() => {
      if (w && !atmNear(w.G, { level: w.level, x: w.me.x, y: w.me.y })) hud.set({ panel: { kind: null } });
    }, 500);
    return () => clearInterval(id);
  }, [w]);
  // the keyboard's digits, Enter, Backspace, Esc
  // biome-ignore lint/correctness/useExhaustiveDependencies: read fresh each key
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (/^Digit\d$|^Numpad\d$/.test(e.code)) key(e.code.slice(-1));
      else if (e.code === "Enter" || e.code === "NumpadEnter") key("E");
      else if (e.code === "Backspace") key("C");
      else if (e.code === "Escape") close();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [step, typed]);

  const btn = (label: string, on: () => void, off = false, id?: string) => (
    <button
      key={id ?? label}
      type="button"
      data-atm-btn={id}
      disabled={off}
      onClick={() => {
        jobSound("atmKey");
        on();
      }}
      style={{
        background: off ? "#0b3523" : "#1f7a4a",
        color: off ? "#5f8f75" : "#eaf6ee",
        border: "1px solid #3aa06a",
        borderRadius: 6,
        padding: "10px 12px",
        font: "600 15px ui-sans-serif, system-ui, sans-serif",
        textAlign: "left",
        cursor: off ? "default" : "pointer",
      }}
    >
      {label}
    </button>
  );
  return (
    <div
      className="pointer-events-auto absolute inset-0 flex items-center justify-center"
      style={{ background: "rgba(5,10,8,.45)" }}
      data-atm-screen={objectId}
    >
      <style>{`@keyframes atm-note{0%{transform:translateY(-34px);opacity:0}30%{opacity:1}100%{transform:translateY(0);opacity:1}}`}</style>
      <div
        style={{
          width: "min(640px, calc(100vw - 32px))",
          background: "linear-gradient(#3a4048,#262a30)",
          borderRadius: 18,
          padding: 18,
          boxShadow: "0 20px 60px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.08)",
        }}
      >
        {/* the screen in its bezel */}
        <div
          style={{
            background: "linear-gradient(#0f4d33,#08291c)",
            borderRadius: 8,
            border: "10px solid #15181b",
            minHeight: 280,
            padding: 16,
            color: "#eaf6ee",
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            boxShadow: "inset 0 0 40px rgba(0,0,0,.45)",
          }}
        >
          <div
            style={{
              font: "700 18px ui-sans-serif",
              letterSpacing: ".08em",
              borderBottom: "1px solid #2f8a5a",
              paddingBottom: 8,
            }}
          >
            {tt("bank")}
          </div>
          <AtmMoves
            a={a}
            btn={btn}
            machine
            onExit={close}
            grid={(c) => (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 14 }}>
                {step === "menu" && <div style={{ fontSize: 17, gridColumn: "1 / -1" }}>{tt("hello")}</div>}
                {c}
              </div>
            )}
            typedView={
              <div style={{ marginTop: 18 }}>
                <div style={{ opacity: 0.8 }}>{tt("type")}</div>
                <div
                  style={{ font: "400 40px var(--f-num, ui-monospace)", margin: "10px 0", letterSpacing: ".05em" }}
                  data-atm-typed={typed}
                >
                  {fmtMoney(Number(typed) || 0)}
                </div>
                <div style={{ opacity: 0.7, fontSize: 13 }}>
                  {step === "type-out" ? `${tt("inBank")}: ${fmtMoney(a.bank)}` : `${tt("cash")}: ${fmtMoney(a.cash)}`}
                </div>
              </div>
            }
          />
        </div>
        <div style={{ display: "flex", gap: 18, marginTop: 14, alignItems: "flex-start" }}>
          {/* the keypad: the digits, cancel / clear / enter */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 44px)", gap: 6 }}>
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", ""].map((k, i) =>
              k ? (
                <button
                  // biome-ignore lint/suspicious/noArrayIndexKey: a fixed keypad
                  key={i}
                  type="button"
                  onClick={() => key(k)}
                  style={{
                    height: 36,
                    borderRadius: 5,
                    border: "1px solid #6b737b",
                    background: "linear-gradient(#c7ccd1,#9aa2aa)",
                    font: "700 16px ui-sans-serif",
                    color: "#222",
                  }}
                >
                  {k}
                </button>
              ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed keypad
                <span key={i} />
              ),
            )}
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            {(
              [
                ["X", "cancel", "#b8433a"],
                ["C", "clear", "#d4b13c"],
                ["E", "enter", "#3c9a5a"],
              ] as const
            ).map(([k, w0, bg]) => (
              <button
                key={k}
                type="button"
                onClick={() => key(k)}
                style={{
                  width: 96,
                  height: 36,
                  borderRadius: 5,
                  border: "1px solid rgba(0,0,0,.4)",
                  background: bg,
                  font: "700 13px ui-sans-serif",
                  color: "#fff",
                }}
              >
                {tt(w0)}
              </button>
            ))}
          </div>
          {/* the notes' mouth: what comes out of it */}
          <div
            style={{
              flex: 1,
              height: 118,
              position: "relative",
              borderRadius: 6,
              background: "#111316",
              border: "2px solid #9aa2aa",
              overflow: "hidden",
            }}
            data-atm-mouth={a.notes}
          >
            {Array.from({ length: a.notes }, (_, i) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: the notes counted out
                key={i}
                style={{
                  position: "absolute",
                  left: 14 + i * 3,
                  right: 14 - i * 3,
                  top: 14 + i * 9,
                  height: 46,
                  borderRadius: 3,
                  background: i % 2 ? "#6aa66f" : "#5e9a62",
                  border: "1px solid #3f7a48",
                  boxShadow: "0 2px 4px rgba(0,0,0,.4)",
                  animation: `atm-note .4s ${i * 0.12}s ease-out both`,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
