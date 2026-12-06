"use client";

import { ATM_MAX, fmtMoney } from "@yutopia/shared/jobs";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useLang } from "@/lib/i18n";
import { jobSound } from "@/world/jobs-sound";
import { useHud } from "@/world/store";
import { useWorld } from "./ctx";

// (plan 173 phase 6.6) The cash machine's moves — one screen, two skins: the machine's own green screen at the ATM
// (AtmScreen: its bezel, keypad and the notes' mouth round it) and the phone's Bank while I stand at one. Take out
// (the usual sums, or another), put in (all, or another), the bank's answer. The server checks it all again
// (money:atm: within reach of an ATM, never past what's there).

export const ATM_WORDS: Record<string, [string, string]> = {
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
export const SUMS = [20, 50, 100, 200, 500];

export type AtmStep = "menu" | "out" | "in" | "type-out" | "type-in" | "balance" | "wait" | "done";

/** The moves' state: which step, the sum typed, the bank's answer — and the notes counted out (the machine's mouth). */
export function useAtm() {
  const pt = useLang() === "pt";
  const w = useWorld();
  const money = useHud((s) => s.money);
  const [step, setStep] = useState<AtmStep>("menu");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [notes, setNotes] = useState(0);
  const seq = useRef(money?.seq ?? 0);
  const tt = (k: string) => ATM_WORDS[k]?.[pt ? 1 : 0] ?? k;
  const cash = money?.cash ?? 0;
  const bank = money?.bank ?? 0;
  // the bank's answer: an ATM move came — notes out (or in), the screen says so
  // biome-ignore lint/correctness/useExhaustiveDependencies: the words follow the language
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
    setStep("done");
  }, [money]);
  const ask = (n: number) => {
    if (!w || !n) return;
    if ((n > 0 && n > bank) || (n < 0 && -n > cash)) {
      setNote(tt("short"));
      setStep("done");
      return;
    }
    setStep("wait");
    w.send("money:atm", { n });
    // (no answer: the bank refused — its toast says why)
    setTimeout(() => setStep((s) => (s === "wait" ? "menu" : s)), 3000);
  };
  const typing = step === "type-out" || step === "type-in";
  /** a key of the keypad: a digit, C (clear), X (cancel), E (enter) */
  const key = (k: string) => {
    jobSound("atmKey");
    if (k === "C") return setTyped("");
    if (k === "X") {
      setTyped("");
      return setStep("menu");
    }
    if (k === "E") {
      const n = Math.min(ATM_MAX, Number(typed) || 0);
      setTyped("");
      return ask(step === "type-in" ? -n : n);
    }
    if (typing) setTyped((t) => (t.length < 6 ? (t + k).replace(/^0+/, "") : t));
  };
  const again = () => {
    setNotes(0);
    setStep("menu");
  };
  return { tt, step, setStep, typed, setTyped, note, notes, cash, bank, ask, key, typing, again };
}
export type Atm = ReturnType<typeof useAtm>;

/** A button of the moves, in the skin's own look. */
export type AtmBtn = (label: string, on: () => void, off?: boolean, id?: string) => ReactNode;

/** The moves themselves, the same on both: the skin draws the buttons and the sum being typed. `machine`: the
 *  machine's own steps too (Balance, Exit — on the phone the balance is above, and Back is the phone's). */
export function AtmMoves({
  a,
  btn,
  typedView,
  machine,
  onExit,
  grid,
}: {
  a: Atm;
  btn: AtmBtn;
  typedView: ReactNode;
  machine?: boolean;
  onExit?: () => void;
  grid: (children: ReactNode) => ReactNode;
}) {
  const { tt, step, setStep, cash, bank, ask } = a;
  return (
    <div data-atm-step={step}>
      {step === "menu" &&
        grid(
          <>
            {btn(tt("out"), () => setStep("out"), bank <= 0, "out")}
            {btn(tt("in"), () => setStep("in"), cash <= 0, "in")}
            {machine && btn(tt("balance"), () => setStep("balance"), false, "balance")}
            {machine && onExit && btn(tt("exit"), onExit, false, "exit")}
          </>,
        )}
      {step === "out" &&
        grid(
          <>
            {SUMS.map((n) => btn(fmtMoney(n), () => ask(n), n > bank, `out-${n}`))}
            {btn(tt("other"), () => setStep("type-out"), bank <= 0, "type-out")}
            {btn(tt("back"), () => setStep("menu"), false, "back")}
          </>,
        )}
      {step === "in" &&
        grid(
          <>
            {btn(`${tt("allIn")} · ${fmtMoney(cash)}`, () => ask(-Math.min(cash, ATM_MAX)), cash <= 0, "all-in")}
            {btn(tt("other"), () => setStep("type-in"), cash <= 0, "type-in")}
            {btn(tt("back"), () => setStep("menu"), false, "back")}
          </>,
        )}
      {a.typing && typedView}
      {step === "balance" && (
        <div style={{ marginTop: 16, display: "grid", gap: 8 }}>
          <div>
            {tt("cash")}: <b data-atm-cash={cash}>{fmtMoney(cash)}</b>
          </div>
          <div>
            {tt("inBank")}: <b data-atm-bank={bank}>{fmtMoney(bank)}</b>
          </div>
          <div style={{ marginTop: 8 }}>{btn(tt("back"), () => setStep("menu"), false, "back")}</div>
        </div>
      )}
      {step === "wait" && <div style={{ margin: machine ? "40px 0 0" : "10px 0", fontSize: 18 }}>{tt("wait")}</div>}
      {step === "done" && (
        <div style={{ marginTop: machine ? 20 : 8, display: "grid", gap: 12 }}>
          <div style={{ fontSize: machine ? 19 : 15 }} data-atm-note>
            {a.note}
          </div>
          {grid(
            <>
              {btn(tt("back"), a.again, false, "again")}
              {machine && onExit && btn(tt("exit"), onExit, false, "exit")}
            </>,
          )}
        </div>
      )}
    </div>
  );
}
