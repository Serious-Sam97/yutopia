"use client";

import {
  EMBLEMS,
  type Emblem,
  LIVERY_COLOURS,
  LIVERY_SUB_MAX,
  LIVERY_TEXT_MAX,
  type Livery,
  type LiveryStyle,
  READY_LIVERIES,
  validLivery,
} from "@yutopia/shared/car";
import { useEffect, useRef, useState } from "react";
import { addStrings, trMaybe } from "@/lib/i18n";
import { drawEmblem } from "@/world/tp/car/livery-paint";

// (docs/plan/160-liveries.md, phases 5–6) A car's livery at MOTORS: none, one of the dealer's ready ones (its colours
// changeable), or one made by its owner — a band, a swoosh or plain lettering, an emblem of the set, their own words
// and colours. The stand shows it on the car as it'll be; the server checks it (shared validLivery) and keeps it in
// the car's look, so everyone sees it.

addStrings(
  {
    motorsLivery: ["Livery", "Adesivagem"],
    livery_none: ["None", "Nenhuma"],
    "livery_stripes-white": ["White stripes", "Faixas brancas"],
    "livery_stripes-red": ["Red stripes", "Faixas vermelhas"],
    "livery_racing-white": ["Racing, white", "Corrida, branca"],
    "livery_racing-blue": ["Racing, blue", "Corrida, azul"],
    "livery_rally-7": ["Rally No. 7", "Rali nº 7"],
    "livery_rally-21": ["Rally No. 21", "Rali nº 21"],
    "livery_band-teal": ["Teal band", "Faixa turquesa"],
    "livery_swoosh-green": ["Green swoosh", "Onda verde"],
    liveryMake: ["Make your own", "Criar a sua"],
    liveryStyle_band: ["Band", "Faixa"],
    liveryStyle_swoosh: ["Swoosh", "Onda"],
    liveryStyle_company: ["Lettering", "Letreiro"],
    liveryEmblem: ["Emblem", "Emblema"],
    liveryText: ["Name", "Nome"],
    liverySub: ["A line under it", "Uma linha embaixo"],
    liveryNumber: ["Number", "Número"],
    liveryC1: ["Main colour", "Cor principal"],
    liveryC2: ["Second colour", "Segunda cor"],
    liveryInk: ["Lettering", "Letras"],
    liveryNo: ["Those words can't go on a car.", "Essas palavras não podem ir num carro."],
  },
  "yutopia-car",
);

const MADE: LiveryStyle[] = ["band", "swoosh", "company"];
const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
const tm = (k: string) => trMaybe(k) ?? k;

/** An emblem drawn small (the painter's own). */
function EmblemIcon({ e, c1, c2, letter }: { e: Emblem; c1: number; c2: number; letter: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, 48, 48);
    drawEmblem(g, e, 24, 24, 22, hex(c2), hex(c1), letter);
  }, [e, c1, c2, letter]);
  return <canvas ref={ref} width={48} height={48} style={{ width: 28, height: 28 }} />;
}

/** Which of the picker's choices a worn livery is: none, a ready one (its style and words — the one in its colours
 *  if there is, else the first of that style), or one made. */
function modeOf(l: Livery | undefined): string {
  if (!l) return "none";
  const same = READY_LIVERIES.filter((r) => r.livery.style === l.style && r.livery.text === l.text && !l.sub);
  const hit = same.find((r) => r.livery.c1 === l.c1) ?? same[0];
  return hit ? hit.id : "made";
}

export function LiveryPicker({
  value,
  onChange,
  chip,
  label,
  swatch,
}: {
  value: Livery | undefined;
  onChange: (l: Livery | undefined) => void;
  chip: (on: boolean) => React.CSSProperties;
  label: (s: string) => React.ReactNode;
  swatch: (c: number | null, on: boolean, onClick: () => void, data: Record<string, string>) => React.ReactNode;
}) {
  // (which is picked: chosen, not guessed from what it holds — clearing a made one's name mustn't close the maker)
  const [mode, setMode] = useState(() => modeOf(value));
  const made = mode === "made" && !!value;
  const set = (p: Partial<Livery>) => value && onChange({ ...value, ...p });
  // (words not allowed, or not paintable: said here, the server refuses them too)
  const bad = !!value && !validLivery(value);
  const colours = (k: "c1" | "c2" | "ink", name: string) =>
    value && (
      <div>
        {label(name)}
        <div className="flex flex-wrap gap-2 mt-2 max-w-[330px]">
          {LIVERY_COLOURS.map((c, i) =>
            swatch(c, c === value[k], () => set({ [k]: c }), { [`data-livery-${k}`]: String(i) }),
          )}
        </div>
      </div>
    );
  return (
    <div data-livery>
      {label("motorsLivery")}
      <div className="flex flex-wrap gap-2 mt-1.5">
        <button
          type="button"
          aria-pressed={!value}
          data-livery-pick="none"
          className="rounded-md px-2.5 py-1 text-xs"
          style={chip(!value)}
          onClick={() => {
            setMode("none");
            onChange(undefined);
          }}
        >
          {tm("livery_none")}
        </button>
        {READY_LIVERIES.map((r) => {
          const on = mode === r.id && !!value;
          return (
            <button
              type="button"
              key={r.id}
              aria-pressed={on}
              data-livery-pick={r.id}
              className="rounded-md px-2.5 py-1 text-xs"
              style={chip(on)}
              onClick={() => {
                setMode(r.id);
                onChange({ ...r.livery });
              }}
            >
              {tm(`livery_${r.id}`)}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={made}
          data-livery-pick="made"
          className="rounded-md px-2.5 py-1 text-xs"
          style={chip(made)}
          onClick={() => {
            if (made) return;
            setMode("made");
            onChange({
              style: "company",
              c1: 0x1f2f4f,
              c2: 0xf2f2ee,
              ink: 0x1f2f4f,
              emblem: "star",
              text: tm("liveryText"),
            });
          }}
        >
          {tm("liveryMake")}
        </button>
      </div>
      {made && value && (
        <div className="flex flex-col gap-3 mt-3">
          <div className="flex flex-wrap gap-2">
            {MADE.map((s) => (
              <button
                type="button"
                key={s}
                aria-pressed={value.style === s}
                data-livery-style={s}
                className="rounded-md px-2.5 py-1 text-xs"
                style={chip(value.style === s)}
                onClick={() => set({ style: s })}
              >
                {tm(`liveryStyle_${s}`)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <label className="flex flex-col gap-1">
              {label("liveryText")}
              <input
                className="vfd-window text-sm px-2 py-1 w-[220px] bg-transparent outline-none"
                value={value.text ?? ""}
                maxLength={LIVERY_TEXT_MAX}
                data-livery-text
                onChange={(e) => set({ text: e.target.value || undefined })}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </label>
            <label className="flex flex-col gap-1">
              {label("liverySub")}
              <input
                className="vfd-window text-sm px-2 py-1 w-[260px] bg-transparent outline-none"
                value={value.sub ?? ""}
                maxLength={LIVERY_SUB_MAX}
                data-livery-sub
                onChange={(e) => set({ sub: e.target.value || undefined })}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </label>
          </div>
          <div>
            {label("liveryEmblem")}
            <div className="flex flex-wrap gap-1.5 mt-1.5 max-w-[520px]">
              <button
                type="button"
                aria-pressed={!value.emblem}
                data-livery-emblem="none"
                className="rounded-md grid place-items-center mono text-[10px]"
                style={{ ...chip(!value.emblem), width: 36, height: 36 }}
                onClick={() => set({ emblem: undefined })}
              >
                —
              </button>
              {EMBLEMS.map((e) => (
                <button
                  type="button"
                  key={e}
                  aria-pressed={value.emblem === e}
                  aria-label={e}
                  data-livery-emblem={e}
                  className="rounded-md grid place-items-center"
                  style={{ ...chip(value.emblem === e), width: 36, height: 36 }}
                  onClick={() => set({ emblem: e })}
                >
                  <EmblemIcon e={e} c1={value.c1} c2={value.c2} letter={(value.text ?? "?").slice(0, 1)} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {value && (
        <div className="flex flex-wrap gap-x-6 gap-y-3 mt-3">
          {colours("c1", "liveryC1")}
          {colours("c2", "liveryC2")}
          {(made || value.style === "rally") && colours("ink", "liveryInk")}
          {value.style === "rally" && (
            <label className="flex flex-col gap-1">
              {label("liveryNumber")}
              <input
                className="vfd-window lcd text-xl px-2 py-0.5 w-[80px] bg-transparent outline-none"
                value={value.text ?? ""}
                maxLength={3}
                data-livery-number
                onChange={(e) => set({ text: e.target.value.replace(/\D/g, "").slice(0, 3) || undefined })}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </label>
          )}
        </div>
      )}
      {bad && (
        <p className="text-xs mt-2" role="alert" style={{ color: "var(--warn)" }} data-livery-bad>
          {tm("liveryNo")}
        </p>
      )}
    </div>
  );
}
