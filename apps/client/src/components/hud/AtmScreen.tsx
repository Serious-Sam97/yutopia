"use client";

import { ATM_MAX, fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/lib/i18n";
import { jobSound } from "@/world/jobs-sound";
import { atmNear } from "@/world/jobs-near";
import { hud, useHud } from "@/world/store";
import { useWorld } from "./ctx";

// (docs/plan/150-jobs-core-quality.md, phase 5 — F2a) The cash machine's own screen, at the machine: facing it, its
// green screen up close — take out (the usual sums, or typed on its keypad), put in, the balance —, each key's beep,
// and the notes counted out of its mouth (the dispenser's whirr) when the bank says so. The server checks it all again
// (money:atm: within reach of an ATM, never past what's there). Walking off, Esc or Exit: closed.

const WORDS: Record<string, [string, string]> = {
  bank: ["§ YUTOPIA BANK", "§ BANCO YUTOPIA"],
  hello: ["What would you like to do?", "O que você deseja fazer?"],
  out: ["Take out", "Sacar"],
  in: ["Put in", "Depositar"],
  balance: ["Balance", "Saldo"],
  other: ["Other sum", "Outro valor"],
  allIn: ["All my cash", "Todo o dinheiro"],
  exit: ["Exit", "Sair"],
  back: ["Back", "Voltar"],
  cash: ["Cash on you", "Dinheiro na mão"],
  inBank: ["In the bank", "No banco"],
  type: ["Type the sum, then Enter", "Digite o valor e Enter"],
  enter: ["Enter", "Entra"],
  clear: ["Clear", "Corrige"],
  cancel: ["Cancel", "Anula"],
  take: ["Take your notes", "Retire suas notas"],
  thanks: ["Put in. Thank you.", "Depositado. Obrigado."],
  short: ["Not that much", "Saldo insuficiente"],
  wait: ["One moment…", "Um momento…"],
};

type Screen = "menu" | "out" | "in" | "type-out" | "type-in" | "balance" | "wait" | "done";

export function AtmScreen({ objectId }: { objectId: string }) {
  const pt = useLang() === "pt";
  const w = useWorld();
  const money = useHud((s) => s.money);
  const [screen, setScreen] = useState<Screen>("menu");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [notes, setNotes] = useState(0);
  const seq = useRef(money?.seq ?? 0);
  const tt = (k: string) => WORDS[k]?.[pt ? 1 : 0] ?? k;
  const close = () => hud.set({ panel: { kind: null } });
  const cash = money?.cash ?? 0;
  const bank = money?.bank ?? 0;

  // (walked off from the machine: closed)
  useEffect(() => {
    const id = setInterval(() => {
      if (w && !atmNear(w.G, { level: w.level, x: w.me.x, y: w.me.y })) hud.set({ panel: { kind: null } });
    }, 500);
    return () => clearInterval(id);
  }, [w]);
  // the bank's answer: an ATM move came — notes out (or in), the screen says so
  useEffect(() => {
    if (!money || money.seq === seq.current) return;
    seq.current = money.seq;
    if (money.why !== "atm" || !money.d) return;
    if (money.d.cash > 0) {
      jobSound("atmNotes");
      setNotes(Math.min(8, Math.max(2, Math.round(Math.log10(money.d.cash) * 2))));
      setNote(`${tt("take")} · ${fmtMoney(money.d.cash)}`);
    } else {
      jobSound("atmKey");
      setNote(tt("thanks"));
    }
    setScreen("done");
    // biome-ignore lint/correctness/useExhaustiveDependencies: the words follow the language
  }, [money]);

  const ask = (n: number) => {
    if (!w || !n) return;
    if ((n > 0 && n > bank) || (n < 0 && -n > cash)) {
      setNote(tt("short"));
      setScreen("done");
      return;
    }
    setScreen("wait");
    w.send("money:atm", { n });
    // (no answer: the bank refused — its toast says why)
    setTimeout(() => setScreen((s) => (s === "wait" ? "menu" : s)), 3000);
  };
  const key = (k: string) => {
    jobSound("atmKey");
    if (k === "C") return setTyped("");
    if (k === "X") {
      setTyped("");
      return setScreen("menu");
    }
    if (k === "E") {
      const n = Math.min(ATM_MAX, Number(typed) || 0);
      setTyped("");
      return ask(screen === "type-in" ? -n : n);
    }
    if (screen === "type-out" || screen === "type-in") setTyped((t) => (t.length < 6 ? (t + k).replace(/^0+/, "") : t));
  };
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
  }, [screen, typed]);

  const btn = (label: string, on: () => void, off = false) => (
    <button
      type="button"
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
  const sums = [20, 50, 100, 200, 500];
  const typing = screen === "type-out" || screen === "type-in";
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
          {screen === "menu" && (
            <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
              <div style={{ fontSize: 17 }}>{tt("hello")}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {btn(tt("out"), () => setScreen("out"), bank <= 0)}
                {btn(tt("in"), () => setScreen("in"), cash <= 0)}
                {btn(tt("balance"), () => setScreen("balance"))}
                {btn(tt("exit"), close)}
              </div>
            </div>
          )}
          {screen === "out" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 14 }}>
              {sums.map((n) => btn(fmtMoney(n), () => ask(n), n > bank))}
              {btn(tt("other"), () => setScreen("type-out"), bank <= 0)}
              {btn(tt("back"), () => setScreen("menu"))}
            </div>
          )}
          {screen === "in" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 14 }}>
              {btn(`${tt("allIn")} · ${fmtMoney(cash)}`, () => ask(-Math.min(cash, ATM_MAX)), cash <= 0)}
              {btn(tt("other"), () => setScreen("type-in"), cash <= 0)}
              {btn(tt("back"), () => setScreen("menu"))}
            </div>
          )}
          {typing && (
            <div style={{ marginTop: 18 }}>
              <div style={{ opacity: 0.8 }}>{tt("type")}</div>
              <div
                style={{ font: "400 40px var(--f-num, ui-monospace)", margin: "10px 0", letterSpacing: ".05em" }}
                data-atm-typed={typed}
              >
                {fmtMoney(Number(typed) || 0)}
              </div>
              <div style={{ opacity: 0.7, fontSize: 13 }}>
                {screen === "type-out" ? `${tt("inBank")}: ${fmtMoney(bank)}` : `${tt("cash")}: ${fmtMoney(cash)}`}
              </div>
            </div>
          )}
          {screen === "balance" && (
            <div style={{ marginTop: 16, display: "grid", gap: 8 }}>
              <div>
                {tt("cash")}: <b data-atm-cash={cash}>{fmtMoney(cash)}</b>
              </div>
              <div>
                {tt("inBank")}: <b data-atm-bank={bank}>{fmtMoney(bank)}</b>
              </div>
              <div style={{ marginTop: 8 }}>{btn(tt("back"), () => setScreen("menu"))}</div>
            </div>
          )}
          {screen === "wait" && <div style={{ marginTop: 40, fontSize: 18 }}>{tt("wait")}</div>}
          {screen === "done" && (
            <div style={{ marginTop: 20, display: "grid", gap: 12 }}>
              <div style={{ fontSize: 19 }} data-atm-note>
                {note}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {btn(tt("back"), () => {
                  setNotes(0);
                  setScreen("menu");
                })}
                {btn(tt("exit"), close)}
              </div>
            </div>
          )}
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
            data-atm-mouth={notes}
          >
            {Array.from({ length: notes }, (_, i) => (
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
