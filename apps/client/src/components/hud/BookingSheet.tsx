"use client";

import { BOOK_ACT_MS, CRIMES, type CrimeKind, FOUND, sheetCharges } from "@yutopia/shared/law";
import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { hud, useHud } from "@/world/store";
import { useWorld } from "./ctx";
import s from "./job-offer.module.css";

// (docs/plan/169-police-in-depth.md phase 10, F9a) The booking sheet at the station's desk: who, their stars and
// priors, what the search found, and the charges — what's true of them ticked already, the rest of the book below
// to tick (a false one is the officer's own: a strike, and it doesn't stick). Keys 1–9 tick the first nine; Enter
// books (the photo, then the walk to the cell); Esc puts the sheet down.

const WORDS: Record<string, [string, string]> = {
  cap: ["Booking", "Ficha"],
  stars: ["{n} ★", "{n} ★"],
  priors: ["{n} this week", "{n} nesta semana"],
  none: ["no priors", "sem antecedentes"],
  found: ["Found on them", "Encontrado"],
  nothing: ["not searched, or nothing", "sem revista, ou nada"],
  charges: ["Charges", "Acusações"],
  seen: ["seen or found", "visto ou encontrado"],
  other: ["The rest of the book", "O resto do código"],
  warn: [
    "Only what's true sticks. A false charge is a strike against you.",
    "Só fica o que é verdade. Uma acusação falsa é uma falta sua.",
  ],
  time: ["Cell: {t}", "Cela: {t}"],
  book: ["Book", "Fichar"],
  back: ["Not yet", "Ainda não"],
};

const clock = (ms: number) => {
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};

export function BookingSheet() {
  const pt = useLang() === "pt";
  const L = pt ? 1 : 0;
  const w = useWorld();
  const sheet = useHud((h) => h.lawSheet);
  const [ticked, setTicked] = useState<CrimeKind[]>(() => sheet?.charges ?? []);
  const tt = (k: string, v: Record<string, string | number> = {}) =>
    (WORDS[k]?.[L] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ""));
  const close = () => hud.set({ panel: { kind: null }, lawSheet: null });
  const all = sheet
    ? [...sheet.charges, ...(Object.keys(CRIMES) as CrimeKind[]).filter((k) => !sheet.charges.includes(k))]
    : [];
  const flip = (k: CrimeKind) => setTicked((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));
  const book = () => {
    if (!w || !sheet) return;
    w.send("law:book", { sid: sheet.sid, charges: ticked });
    const now = performance.now();
    hud.set({
      panel: { kind: null },
      lawSheet: null,
      lawCuffing: { sid: sheet.sid, name: sheet.name, at: now, until: now + BOOK_ACT_MS, what: "book" },
    });
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: read fresh each key
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (e.code === "Escape") close();
      else if ((e.code === "Enter" || e.code === "NumpadEnter") && !e.repeat) book();
      else if (n && all[Number(n[1]) - 1]) flip(all[Number(n[1]) - 1]);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [sheet, ticked, w]);

  if (!sheet) return null;
  const { wrong } = sheetCharges(ticked, sheet.charges);
  const row = (k: CrimeKind, i: number) => {
    const on = ticked.includes(k);
    return (
      <button
        type="button"
        key={k}
        className={on ? s.tabOn : s.tab}
        onClick={() => flip(k)}
        aria-pressed={on}
        data-book-charge={k}
        style={{ display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left", padding: "5px 8px" }}
      >
        {i < 9 && <span className="l-key sm">{i + 1}</span>}
        <span style={{ width: 14 }}>{on ? "☑" : "☐"}</span>
        <span style={{ flex: 1 }}>{CRIMES[k].name[L]}</span>
        <span style={{ opacity: 0.6 }}>{"★".repeat(CRIMES[k].stars)}</span>
      </button>
    );
  };
  return (
    <div
      className={`lamp ${s.dim}`}
      data-law-sheet={sheet.sid}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <section className={s.card} role="dialog" aria-modal="true" aria-label={`${tt("cap")} · ${sheet.name}`}>
        <header className={s.head}>
          <div className="l-cap">{tt("cap")}</div>
          <h2 className={s.name}>{sheet.name}</h2>
          <p className={s.blurb}>
            {tt("stars", { n: sheet.stars })} · {sheet.priors ? tt("priors", { n: sheet.priors }) : tt("none")} ·{" "}
            {tt("time", { t: clock(sheet.time) })}
          </p>
        </header>
        <div className={s.sec}>
          <div className="l-cap">{tt("found")}</div>
          <p className={s.blurb} data-book-found>
            {sheet.found.length ? sheet.found.map((f) => FOUND[f][L]).join(", ") : tt("nothing")}
          </p>
        </div>
        <div className={s.sec} style={{ maxHeight: "38vh", overflowY: "auto" }}>
          <div className="l-cap">
            {tt("charges")} · {tt("seen")}
          </div>
          {all.slice(0, sheet.charges.length).map(row)}
          <div className="l-cap" style={{ marginTop: 8 }}>
            {tt("other")}
          </div>
          {all.slice(sheet.charges.length).map((k, i) => row(k, i + sheet.charges.length))}
        </div>
        <p className={wrong.length ? s.blocked : s.kept} data-book-warn={wrong.length}>
          {tt("warn")}
        </p>
        <footer className={s.foot}>
          <button type="button" className={s.hire} onClick={book} data-testid="law-sheet-book">
            <span className={`l-key sm ${s.keyDark}`}>↵</span>
            {tt("book")}
          </button>
          <button type="button" className={s.later} onClick={close} data-testid="law-sheet-back">
            <span className="l-key sm">Esc</span>
            {tt("back")}
          </button>
        </footer>
      </section>
    </div>
  );
}
