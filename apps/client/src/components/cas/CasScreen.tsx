"use client";

import {
  AVATAR_OPTIONS,
  type AvatarLayers,
  FACE_AXES,
  FACE_REACH,
  MAX_OUTFITS,
  nameSeed,
  type Outfit,
  outfitOf,
  wearOutfit,
} from "@yutopia/shared";
import { PREMADE_K, premadeFace, premadeFaces } from "@yutopia/shared/face-parts";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/lib/i18n";
import type { BodyPart, Focus, Studio } from "@/world/cas/studio";
import {
  ANY_GREY,
  CLOTH,
  faceOfLook,
  heightNow,
  optionsOf,
  optName,
  REGION_PRESETS,
  REGIONS,
  type Region,
  SKIN,
  type Slot,
  SUBS,
  shuffle,
  TABS,
  type Tab,
  w,
  weightNow,
  withFace,
  withHeight,
  withWeight,
} from "./catalog";
import { casSound } from "./sound";
import { Thumb, useSheets } from "./Thumb";

// Plan 138 (docs/plan/138-the-wardrobe-cas.md): the wardrobe's look screen, after The Sims 3's Create a Sim, in build
// mode's glass (F1a): the person on a stage of their own (world/cas/studio.ts) filling the screen; a tall panel on the
// left with big icon tabs down its edge — Body, Face, Hair, Clothing, Accessories — their pages (a grid of pictures,
// sliders, Style it: colours and patterns); the outfits across the top; undo, redo, the dice, Cancel and Done top right;
// the camera's buttons bottom right. The mouse is free: drag the person to turn them, the wheel zooms, a click on a part
// of the body opens its page.

export type CasMode = "wardrobe" | "first" | "npc";

export interface CasProps {
  look: AvatarLayers;
  /** whose (their name seeds a face left to it, as in the world) */
  name: string;
  mode: CasMode;
  outfits?: Outfit[];
  outfit?: number;
  /** saved (false: not — the screen stays) */
  onDone: (look: AvatarLayers, outfits: Outfit[], outfit: number) => Promise<boolean> | boolean;
  onCancel: () => void;
}

const SUB0: Record<Tab, string> = { body: "shape", face: "premade", hair: "hair", clothes: "top", extras: "hats" };
const TILE = 108;

/** Where the camera looks for a tab's page. */
function focusOf(tab: Tab, sub: string): Focus {
  if (tab === "body") return "body";
  if (tab === "face") return sub === "ears" ? "head" : "face";
  const slot = SUBS[tab].find((s) => s.id === sub)?.slot;
  return slot?.focus ?? "body";
}
/** The page a part of the body opens. */
const PAGE_OF: Record<BodyPart, [Tab, string]> = {
  hair: ["hair", "hair"],
  face: ["face", "premade"],
  top: ["clothes", "top"],
  bottom: ["clothes", "bottom"],
  feet: ["clothes", "shoes"],
};
/** What a slot changing makes them do (look at it). */
const REACT_OF: Partial<Record<keyof AvatarLayers, BodyPart>> = {
  hair: "hair",
  hairColor: "hair",
  beard: "face",
  top: "top",
  outer: "top",
  bottom: "bottom",
  shoes: "feet",
  accessory: "hair",
  eyewear: "face",
  extra: "top",
};

interface Step {
  look: AvatarLayers;
  cur: number;
}

export function CasScreen(p: CasProps) {
  useLang();
  const seed = useMemo(() => (p.name ? nameSeed(p.name) : 0), [p.name]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const studio = useRef<Studio | null>(null);
  const [ready, setReady] = useState(false);
  const [look, setLookState] = useState<AvatarLayers>(p.look);
  const lookRef = useRef(look);
  // (the history: each step the look and the outfit it was worn in — undone, both come back; kept in refs, changed
  // outside React's updaters, `hist` only redraws)
  const past = useRef<Step[]>([]);
  const future = useRef<Step[]>([]);
  const [, setHist] = useState(0);
  const redraw = () => setHist((n) => n + 1);
  const [tab, setTab] = useState<Tab>("body");
  const [subs, setSubs] = useState<Record<Tab, string>>(SUB0);
  const sub = subs[tab];
  const outfitsOn = p.mode !== "npc";
  const [outfits, setOutfits] = useState<Outfit[]>(() =>
    p.outfits?.length ? p.outfits : [outfitOf(p.look, w("outfitName"))],
  );
  const [cur, setCurState] = useState(Math.min(p.outfit ?? 0, Math.max(0, (p.outfits?.length ?? 1) - 1)));
  const curRef = useRef(cur);
  const setCur = (n: number) => {
    curRef.current = n;
    setCurState(n);
  };
  /** the outfits added, taken away, renamed or switched: a change Cancel asks about */
  const [touched, setTouched] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dice, setDice] = useState(false);
  const [walking, setWalking] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const sheets = useSheets();
  const gender = look.gender === "feminine" ? "woman" : "man";
  const changed = useMemo(
    () => JSON.stringify(look) !== JSON.stringify(p.look) || past.current.length > 0 || touched,
    [look, p.look, touched],
  );

  // ── the stage ──
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    let gone = false;
    let s: Studio | null = null;
    void import("@/world/cas/studio").then((m) => {
      if (gone) return;
      s = new m.Studio(c, lookRef.current, p.name);
      s.onReady = () => setReady(true);
      s.setFocus(focusOf("body", "shape"));
      s.start();
      studio.current = s;
    });
    return () => {
      gone = true;
      s?.dispose();
      studio.current = null;
    };
  }, [p.name]);
  useEffect(() => {
    studio.current?.setFocus(focusOf(tab, sub));
  }, [tab, sub]);

  // ── changing the look: kept for undo, shown on the stage, the outfit worn updated ──
  /** `next` on the stage, worn in the outfit `at` (the one worn, unless an undo says another). */
  const show = useCallback(
    (next: AvatarLayers, react?: BodyPart | "spin" | null, at = curRef.current) => {
      lookRef.current = next;
      setLookState(next);
      studio.current?.setLook(next);
      if (react) studio.current?.reactTo(react);
      if (outfitsOn) setOutfits((os) => os.map((o, i) => (i === at ? { ...outfitOf(next, o.name), name: o.name } : o)));
    },
    [outfitsOn],
  );
  const step = (): Step => ({ look: lookRef.current, cur: curRef.current });
  const pushPast = (s: Step) => {
    past.current = [...past.current.slice(-59), s];
    future.current = [];
    redraw();
  };
  const change = (next: AvatarLayers, react?: BodyPart | "spin" | null) => {
    if (JSON.stringify(next) === JSON.stringify(lookRef.current)) return;
    pushPast(step());
    show(next, react);
    casSound("pick");
  };
  /** A slider dragged: shown as it goes, one undo for the whole drag (started by `begin`, kept by `end`). */
  const drag = useRef<Step | null>(null);
  const begin = () => {
    drag.current ??= step();
  };
  const live = (next: AvatarLayers) => show(next);
  const end = () => {
    const was = drag.current;
    drag.current = null;
    if (was && JSON.stringify(was.look) !== JSON.stringify(lookRef.current)) pushPast(was);
  };
  const set = (k: keyof AvatarLayers, v: string) => change({ ...lookRef.current, [k]: v }, REACT_OF[k] ?? null);
  /** back (or on) a step: its look, in the outfit it was worn in */
  const travel = (from: React.MutableRefObject<Step[]>, to: React.MutableRefObject<Step[]>, last: boolean) => {
    const h = from.current;
    if (!h.length) return;
    const s = last ? h[h.length - 1] : h[0];
    from.current = last ? h.slice(0, -1) : h.slice(1);
    to.current = last ? [step(), ...to.current] : [...to.current, step()];
    const spin = s.cur !== curRef.current;
    setCur(s.cur);
    show(s.look, spin ? "spin" : null, s.cur);
    casSound("soft");
    redraw();
  };
  const undo = () => travel(past, future, true);
  const redo = () => travel(future, past, false);
  const colour = (k: keyof AvatarLayers, c: string) => {
    set(k, c);
    setRecent((r) => [c, ...r.filter((x) => x !== c)].slice(0, 8));
  };

  // ── outfits (F6a) ──
  const wearN = (i: number) => {
    const o = outfits[i];
    if (!o || i === curRef.current) return;
    pushPast(step());
    setCur(i);
    setTouched(true);
    const next = wearOutfit(lookRef.current, o);
    lookRef.current = next;
    setLookState(next);
    studio.current?.setLook(next);
    studio.current?.reactTo("spin");
    casSound("spin");
  };
  const addOutfit = () => {
    if (outfits.length >= MAX_OUTFITS) return;
    const names = w("outfitNames").split(",");
    const name = names.find((n) => !outfits.some((o) => o.name === n)) ?? `${w("outfitName")} ${outfits.length + 1}`;
    setOutfits((os) => [...os, outfitOf(lookRef.current, name)]);
    setCur(outfits.length);
    setTouched(true);
    casSound("pick");
  };
  const removeOutfit = (i: number) => {
    if (outfits.length < 2) return;
    const at = curRef.current;
    const rest = outfits.filter((_, j) => j !== i);
    const n = Math.min(at > i ? at - 1 : at === i ? 0 : at, rest.length - 1);
    setOutfits(rest);
    setCur(n);
    setTouched(true);
    // (the history's outfits are places in the list: gone with one taken out)
    past.current = [];
    future.current = [];
    redraw();
    if (at === i) {
      // (the next one worn as it is — not written over)
      const next = wearOutfit(lookRef.current, rest[n]);
      lookRef.current = next;
      setLookState(next);
      studio.current?.setLook(next);
    }
  };
  const renameOutfit = (i: number, name: string) => {
    const n = name.trim().slice(0, 24);
    if (n && n !== outfits[i]?.name) setTouched(true);
    setOutfits((os) => os.map((o, j) => (j === i ? { ...o, name: n || o.name } : o)));
  };

  // ── leaving ──
  const done = async () => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    const at = curRef.current;
    const os = outfitsOn ? outfits.map((o, i) => (i === at ? { ...outfitOf(lookRef.current, o.name) } : o)) : [];
    const ok = await Promise.resolve(p.onDone(lookRef.current, os, at)).catch(() => false);
    setSaving(false);
    if (ok) casSound("done");
    else setFailed(true);
  };
  const cancel = () => {
    // (not while it's being saved: it'd be told lost and land anyway)
    if (p.mode === "first" || saving) return;
    if (changed && !confirm) return setConfirm(true);
    p.onCancel();
  };
  // (the question asked: its "stay" focused — Enter keeps you, Tab reaches "leave")
  const stayRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirm) stayRef.current?.focus();
  }, [confirm]);
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;

  // the keys: Esc leaves (asking first if changed), Ctrl/⌘+Z undoes, +Shift (or Y) redoes — kept from the world's: a
  // key on the screen's own controls goes on to them (a slider's arrows, the name being typed) and is stopped at the
  // screen's root (`onKeyDown` there); any other is stopped here
  const root = useRef<HTMLDivElement>(null);
  const keys = useRef({ undo, redo });
  keys.current = { undo, redo };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const inside = !!t && !!root.current?.contains(t);
      // (a name being typed: its own keys — Esc there puts it down, not the screen)
      if (inside && t?.closest?.("input[type=text], textarea")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (confirm) return setConfirm(false);
        cancelRef.current();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.shiftKey || e.key.toLowerCase() === "y") keys.current.redo();
        else keys.current.undo();
        return;
      }
      if (!inside) e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [confirm]);

  // ── the stage's mouse: drag turns, the wheel zooms, a click opens the part's page ──
  const ptr = useRef<{ x: number; y: number; moved: number; id: number } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    ptr.current = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = ptr.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    d.moved += Math.abs(dx) + Math.abs(e.clientY - d.y);
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.moved > 4) studio.current?.turn(dx * 0.012);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = ptr.current;
    ptr.current = null;
    if (!d || d.moved > 4 || e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const part = studio.current?.partAt(e.clientX - r.left, e.clientY - r.top);
    if (!part) return;
    const [t, s] = PAGE_OF[part];
    setTab(t);
    setSubs((v) => ({ ...v, [t]: s }));
    casSound("soft");
  };
  const onWheel = (e: React.WheelEvent) => studio.current?.zoom(e.deltaY > 0 ? 1.08 : 1 / 1.08);

  const toggleWalk = () => {
    const on = !walking;
    setWalking(on);
    studio.current?.setWalking(on);
  };

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={w("title")}
      className="gl fixed inset-0 z-[60] select-none"
      style={{ background: "var(--cas-stage)" }}
      // (its own controls' keys, after them: not on to the world's)
      onKeyDown={(e) => e.nativeEvent.stopImmediatePropagation()}
    >
      <canvas
        ref={canvas}
        data-cas-stage
        aria-label={w("title")}
        className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          ptr.current = null;
        }}
        onWheel={onWheel}
        onDoubleClick={() => studio.current?.reset()}
        onContextMenu={(e) => e.preventDefault()}
      />
      {/* the page's panel on the left */}
      <section
        aria-label={w("title")}
        className="gl-panel gl-pop absolute left-4 top-4 bottom-4 flex w-[468px] overflow-hidden"
      >
        <nav className="flex w-[88px] shrink-0 flex-col items-center gap-2 py-4" aria-label={w("title")}>
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              data-cas-tab={t}
              aria-pressed={tab === t}
              className="gl-btn !h-[70px] !w-[70px] !rounded-[22px] !p-0 flex-col !gap-1"
              onClick={() => {
                setTab(t);
                casSound("soft");
              }}
            >
              <TabIcon tab={t} />
              <span className="text-[10.5px] leading-none">{w(`tab_${t}`)}</span>
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col py-4 pr-4" style={{ borderLeft: "1px solid var(--glass-hair)" }}>
          <header className="flex items-center gap-2 px-3 pb-2">
            <h2 className="gl-title">{w(`tab_${tab}`)}</h2>
            <span className="flex-1" />
            {p.mode === "first" && <span className="gl-chip">{w("welcome")}</span>}
          </header>
          {SUBS[tab].length > 1 && (
            <div className="flex flex-wrap gap-1 px-3 pb-3">
              {SUBS[tab].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  data-cas-sub={s.id}
                  aria-pressed={sub === s.id}
                  className="gl-btn gl-sm"
                  onClick={() => {
                    setSubs((v) => ({ ...v, [tab]: s.id }));
                    casSound("soft");
                  }}
                >
                  {w(`sub_${s.id}`)}
                </button>
              ))}
            </div>
          )}
          <div className="gl-scroll min-h-0 flex-1 overflow-y-auto px-3">
            <Page
              tab={tab}
              sub={sub}
              look={look}
              seed={seed}
              gender={gender}
              sheets={sheets}
              walking={walking}
              recent={recent}
              set={set}
              colour={colour}
              change={change}
              begin={begin}
              live={live}
              end={end}
              walk={toggleWalk}
            />
          </div>
        </div>
      </section>

      {/* the outfits across the top (F6a) */}
      {outfitsOn && (tab === "clothes" || tab === "extras") && (
        <Outfits outfits={outfits} cur={cur} wear={wearN} add={addOutfit} remove={removeOutfit} rename={renameOutfit} />
      )}

      {/* undo, redo, the dice, Cancel, Done */}
      <div className="gl-panel absolute right-4 top-4 flex h-[60px] items-center gap-1.5 px-2.5">
        <button
          type="button"
          className="gl-btn gl-round"
          title={w("undo")}
          disabled={!past.current.length}
          onClick={undo}
        >
          <Glyph d="M9 7H4V2M4.5 7A8 8 0 1 1 6 17" />
        </button>
        <button
          type="button"
          className="gl-btn gl-round"
          title={w("redo")}
          disabled={!future.current.length}
          onClick={redo}
        >
          <Glyph d="M15 7h5V2M19.5 7A8 8 0 1 0 18 17" />
        </button>
        <span className="gl-sep" aria-hidden />
        <div className="relative">
          <button
            type="button"
            className="gl-btn gl-round"
            title={w("dice")}
            aria-expanded={dice}
            data-cas-dice
            onClick={() => setDice((d) => !d)}
          >
            <Dice />
          </button>
          {dice && (
            <div className="gl-panel gl-pop absolute right-0 top-[52px] z-10 flex flex-col gap-1.5 p-2">
              <button
                type="button"
                className="gl-btn gl-sm"
                onClick={() => {
                  setDice(false);
                  change(shuffle(lookRef.current, tab, seed), tab === "clothes" ? "top" : null);
                }}
              >
                {w("dicePage")}
              </button>
              <button
                type="button"
                className="gl-btn gl-sm"
                onClick={() => {
                  setDice(false);
                  change(shuffle(lookRef.current, "all", seed), "top");
                }}
              >
                {w("diceAll")}
              </button>
            </div>
          )}
        </div>
        <span className="gl-sep" aria-hidden />
        {p.mode !== "first" && (
          <button type="button" className="gl-btn gl-bad" data-cas-cancel disabled={saving} onClick={cancel}>
            <Glyph d="M6 6l12 12M18 6L6 18" />
            {w("cancel")}
          </button>
        )}
        <button
          type="button"
          className="gl-btn gl-go !px-4"
          data-cas-done
          disabled={saving}
          onClick={() => void done()}
        >
          <Glyph d="M5 12.5l4.5 4.5L19 7" />
          {saving ? w("saving") : p.mode === "first" ? w("enterTown") : w("done")}
        </button>
      </div>
      {failed && (
        <div className="gl-panel gl-tag absolute right-4 top-[84px]" role="alert" style={{ color: "var(--glass-bad)" }}>
          {w("notSaved")}
        </div>
      )}

      {/* the camera's buttons */}
      <div className="gl-panel absolute right-4 bottom-4 flex h-[58px] items-center gap-1.5 px-2.5">
        <button type="button" className="gl-btn gl-round" title={w("turnL")} onClick={() => studio.current?.turn(-0.6)}>
          <Glyph d="M20 12a8 8 0 1 1-3-6.2M17 2v4h-4" />
        </button>
        <button type="button" className="gl-btn gl-round" title={w("turnR")} onClick={() => studio.current?.turn(0.6)}>
          <Glyph d="M4 12a8 8 0 1 0 3-6.2M7 2v4h4" />
        </button>
        <span className="gl-sep" aria-hidden />
        <button type="button" className="gl-btn gl-round" title={w("zoomIn")} onClick={() => studio.current?.zoom(0.8)}>
          <Glyph d="M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM21 21l-5-5M8 11h6M11 8v6" />
        </button>
        <button
          type="button"
          className="gl-btn gl-round"
          title={w("zoomOut")}
          onClick={() => studio.current?.zoom(1.25)}
        >
          <Glyph d="M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM21 21l-5-5M8 11h6" />
        </button>
        <button
          type="button"
          className="gl-btn gl-round"
          title={w("resetView")}
          onClick={() => studio.current?.reset()}
        >
          <Glyph d="M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z" />
        </button>
        <span className="gl-sep" aria-hidden />
        <button type="button" className="gl-btn gl-sm" aria-pressed={walking} onClick={toggleWalk}>
          {walking ? w("stand") : w("walk")}
        </button>
      </div>
      <div
        className="gl-chip pointer-events-none absolute bottom-6 left-[500px] !text-[11.5px] !px-3 !py-2"
        aria-hidden
      >
        {w("hint")}
      </div>

      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ paddingLeft: 480 }}>
          <div className="gl-panel gl-tag flex items-center gap-2">
            <span
              className="inline-block h-3 w-3 animate-spin rounded-full border-2"
              style={{ borderColor: "var(--glass-acc)", borderTopColor: "transparent" }}
            />
            {w("loading")}
          </div>
        </div>
      )}
      {p.mode === "first" && ready && past.current.length === 0 && (
        <div className="gl-panel gl-pop absolute left-[500px] top-4 max-w-[380px] p-4">
          <h3 className="gl-title !text-[18px]">{w("welcome")}</h3>
          <p className="mt-1 text-[13px] font-bold" style={{ color: "var(--glass-dim)" }}>
            {w("welcomeText")}
          </p>
        </div>
      )}
      {confirm && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center"
          style={{ background: "var(--cas-dim)" }}
        >
          <div role="alertdialog" aria-label={w("leaveTitle")} className="gl-panel gl-pop w-[360px] p-5">
            <h3 className="gl-title !text-[19px]">{w("leaveTitle")}</h3>
            <p className="mt-2 text-[13px] font-bold" style={{ color: "var(--glass-dim)" }}>
              {w("leaveText")}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="gl-btn" ref={stayRef} onClick={() => setConfirm(false)}>
                {w("stay")}
              </button>
              <button
                type="button"
                className="gl-btn gl-bad"
                data-cas-leave
                disabled={saving}
                onClick={() => p.onCancel()}
              >
                {w("leave")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── a tab's page ──────────────────────────────────────────────────────────────────────────────────────────────────
interface PageProps {
  tab: Tab;
  sub: string;
  look: AvatarLayers;
  seed: number;
  gender: "man" | "woman";
  sheets: ReturnType<typeof useSheets>;
  walking: boolean;
  recent: string[];
  set: (k: keyof AvatarLayers, v: string) => void;
  colour: (k: keyof AvatarLayers, c: string) => void;
  change: (next: AvatarLayers, react?: BodyPart | "spin" | null) => void;
  begin: () => void;
  live: (next: AvatarLayers) => void;
  end: () => void;
  walk: () => void;
}

function Page(p: PageProps) {
  const { tab, sub, look } = p;
  if (tab === "body") return <BodyPage {...p} />;
  if (tab === "face") return <FacePage {...p} />;
  const slot = SUBS[tab].find((s) => s.id === sub)?.slot;
  if (!slot) return null;
  return (
    <div className="flex flex-col gap-4 pb-4">
      <Grid {...p} slot={slot} />
      <Style {...p} slot={slot} value={String(look[slot.key])} />
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <div className="gl-lab mb-2 mt-1 uppercase">{children}</div>;
}

/** The grid of a slot's options: each a picture of it (baked, F8a), its name under. */
function Grid(p: PageProps & { slot: Slot }) {
  const { slot, look } = p;
  const opts = optionsOf(slot.key);
  const sheet = `${p.gender}|${String(slot.key)}`;
  return (
    <div className="grid grid-cols-3 gap-2" role="listbox" aria-label={w(`sub_${p.sub}`)}>
      {opts.map((o) => {
        const on = look[slot.key] === o;
        return (
          <button
            key={o}
            type="button"
            role="option"
            aria-selected={on}
            data-cas-opt={o}
            title={optName(String(slot.key), o)}
            className="gl-tile flex-col !justify-end"
            style={{ height: TILE + 22 }}
            onClick={() => p.set(slot.key, o)}
          >
            <span className="absolute inset-x-0 top-0" style={{ height: TILE }}>
              <Thumb sheets={p.sheets} sheet={sheet} item={o} px={TILE - 6} />
              {o === "none" && <NoneMark />}
            </span>
            <span className="relative z-[1] w-full truncate px-1 pb-1.5 text-[11px] font-extrabold">
              {optName(String(slot.key), o)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function NoneMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" fill="none" stroke="var(--glass-dim)" strokeWidth="2" />
      <path d="M6 18L18 6" stroke="var(--glass-dim)" strokeWidth="2" />
    </svg>
  );
}

/** Style it (The Sims 3's Create a Style): the piece's colour, its pattern, its second colour (or a shoe's sole). */
function Style(p: PageProps & { slot: Slot; value: string }) {
  const { slot, look } = p;
  if (!slot.color || p.value === "none") return null;
  const pat = slot.pattern ? String(look[slot.pattern]) : "none";
  const second = slot.color2 && (slot.key === "shoes" || pat !== "none");
  return (
    <div className="gl-panel flex flex-col gap-1 p-3" data-cas-style style={{ borderRadius: 16 }}>
      <h3 className="gl-title !text-[15px]">{w("style")}</h3>
      <Label>{w("colour")}</Label>
      <Swatches
        palette={slot.palette}
        value={String(look[slot.color])}
        recent={p.recent}
        pick={(c) => p.colour(slot.color as keyof AvatarLayers, c)}
      />
      {slot.pattern && (
        <>
          <Label>{w("pattern")}</Label>
          <div className="flex flex-wrap gap-1.5">
            {AVATAR_OPTIONS.pattern.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={pat === k}
                title={optName("pattern", k)}
                className="gl-tile !h-[46px] !w-[46px] !rounded-[12px]"
                onClick={() => p.set(slot.pattern as keyof AvatarLayers, k)}
              >
                <span
                  className="absolute inset-[5px] rounded-[8px]"
                  style={{
                    background: patternCss(
                      k,
                      String(look[slot.color as keyof AvatarLayers]),
                      String(look[slot.color2 as keyof AvatarLayers]),
                    ),
                  }}
                />
              </button>
            ))}
          </div>
        </>
      )}
      {second && slot.color2 && (
        <>
          <Label>{slot.key === "shoes" ? w("sole") : w("colour2")}</Label>
          <Swatches
            palette={slot.key === "shoes" ? slot.palette : CLOTH}
            value={String(look[slot.color2])}
            recent={p.recent}
            pick={(c) => p.colour(slot.color2 as keyof AvatarLayers, c)}
          />
        </>
      )}
    </div>
  );
}

/** A pattern's look on a tile, in the piece's colours. */
function patternCss(k: string, a: string, b: string): string {
  switch (k) {
    case "plaid":
      return `repeating-linear-gradient(0deg, ${b}99 0 4px, transparent 4px 12px), repeating-linear-gradient(90deg, ${b}99 0 4px, transparent 4px 12px), ${a}`;
    case "stripes":
      return `repeating-linear-gradient(90deg, ${a} 0 6px, ${b} 6px 9px)`;
    case "check":
      return `conic-gradient(${a} 25%, ${b} 0 50%, ${a} 0 75%, ${b} 0) 0 0 / 12px 12px`;
    case "dots":
      return `radial-gradient(${b} 2px, transparent 2.5px) 0 0 / 8px 8px, ${a}`;
    case "tweed":
      return `repeating-linear-gradient(45deg, ${b}66 0 2px, transparent 2px 4px), repeating-linear-gradient(-45deg, ${b}44 0 2px, transparent 2px 5px), ${a}`;
    case "trim":
      return `linear-gradient(${a}, ${a}) 0 0 / 100% 75% no-repeat, ${b}`;
    default:
      return a;
  }
}

/** A palette's swatches, the recent ones, and any colour (the browser's picker behind a wheel). */
function Swatches(p: { palette: readonly string[]; value: string; recent: string[]; pick: (c: string) => void }) {
  const extra = p.recent.filter((c) => !p.palette.includes(c));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {[...p.palette, ...extra].map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={p.value.toLowerCase() === c.toLowerCase()}
          title={c}
          data-cas-colour={c}
          className="h-[30px] w-[30px] rounded-full"
          style={{
            background: c,
            border: "2px solid var(--glass-hi)",
            boxShadow:
              p.value.toLowerCase() === c.toLowerCase()
                ? "0 0 0 2.5px var(--glass-acc), 0 2px 5px var(--glass-shadow)"
                : "0 1px 4px var(--glass-shadow)",
          }}
          onClick={() => p.pick(c)}
        />
      ))}
      <label
        title={w("anyColour")}
        className="relative h-[30px] w-[30px] cursor-pointer overflow-hidden rounded-full"
        style={{
          background: "var(--cas-wheel)",
          border: "2px solid var(--glass-hi)",
          boxShadow: "0 1px 4px var(--glass-shadow)",
        }}
      >
        <input
          type="color"
          aria-label={w("anyColour")}
          value={/^#[0-9a-f]{6}$/i.test(p.value) ? p.value : ANY_GREY}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={(e) => p.pick(e.target.value)}
        />
      </label>
    </div>
  );
}

/** A slider: a name, its two ends' words, the value. */
function Slider(p: {
  label: string;
  lo?: string;
  hi?: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  begin: () => void;
  input: (v: number) => void;
  end: () => void;
  id?: string;
}) {
  return (
    <div className="mb-3">
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-[12.5px] font-extrabold">{p.label}</span>
      </div>
      <input
        type="range"
        className="cas-range w-full"
        data-cas-slider={p.id}
        aria-label={p.label}
        min={p.min}
        max={p.max}
        step={p.step ?? 1}
        value={p.value}
        onPointerDown={p.begin}
        onKeyDown={p.begin}
        onChange={(e) => p.input(Number(e.target.value))}
        onPointerUp={p.end}
        onKeyUp={p.end}
        onBlur={p.end}
      />
      {(p.lo || p.hi) && (
        <div className="mt-0.5 flex justify-between text-[10.5px] font-bold" style={{ color: "var(--glass-dim)" }}>
          <span>{p.lo}</span>
          <span>{p.hi}</span>
        </div>
      )}
    </div>
  );
}

function BodyPage(p: PageProps) {
  const { look, sub } = p;
  const face = faceOfLook(look, p.seed);
  if (sub === "skin")
    return (
      <div className="pb-4">
        <Label>{w("skin")}</Label>
        <div className="flex flex-wrap gap-2">
          {SKIN.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={look.skin.toLowerCase() === c.toLowerCase()}
              title={c}
              data-cas-colour={c}
              className="h-[54px] w-[54px] rounded-[16px]"
              style={{
                background: `radial-gradient(circle at 35% 30%, #ffffff55, transparent 60%), ${c}`,
                border: "2px solid var(--glass-hi)",
                boxShadow:
                  look.skin.toLowerCase() === c.toLowerCase()
                    ? "0 0 0 3px var(--glass-acc), 0 2px 6px var(--glass-shadow)"
                    : "0 2px 6px var(--glass-shadow)",
              }}
              onClick={() => p.set("skin", c)}
            />
          ))}
        </div>
        <Label>{w("anyColour")}</Label>
        <Swatches palette={[]} value={look.skin} recent={[]} pick={(c) => p.set("skin", c)} />
      </div>
    );
  if (sub === "move")
    return (
      <div className="pb-4">
        <Label>{w("gait")}</Label>
        <div className="mb-3 grid grid-cols-3 gap-2">
          {AVATAR_OPTIONS.gait.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={look.gait === g}
              className="gl-tile !h-[54px] text-[12px] font-extrabold"
              onClick={() => {
                p.set("gait", g);
                if (!p.walking) p.walk();
              }}
            >
              {optName("gait", g)}
            </button>
          ))}
        </div>
        <button type="button" className="gl-btn gl-sm mb-4" aria-pressed={p.walking} onClick={p.walk}>
          {p.walking ? w("stand") : w("walk")}
        </button>
        <Label>{w("stance")}</Label>
        <div className="gl-seg">
          {AVATAR_OPTIONS.stance.map((s) => (
            <button
              key={s}
              type="button"
              className="gl-btn gl-sm"
              aria-pressed={look.stance === s}
              onClick={() => p.set("stance", s)}
            >
              {optName("stance", s)}
            </button>
          ))}
        </div>
      </div>
    );
  return (
    <div className="pb-4">
      <Label>{w("gender")}</Label>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {(["masculine", "feminine"] as const).map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={look.gender === g}
            data-cas-gender={g}
            className="gl-tile !h-[84px] flex-col gap-1"
            onClick={() => p.change({ ...look, gender: g, beard: g === "feminine" ? "none" : look.beard }, "spin")}
          >
            <Figure woman={g === "feminine"} />
            <span className="text-[12px] font-extrabold">{w(g === "feminine" ? "woman" : "man")}</span>
          </button>
        ))}
      </div>
      <Slider
        id="weight"
        label={w("weight")}
        lo={w("thin")}
        hi={w("heavy")}
        min={-10}
        max={10}
        value={weightNow(look)}
        begin={p.begin}
        input={(v) => p.live(withWeight(look, v))}
        end={p.end}
      />
      <Slider
        id="fit"
        label={w("firm")}
        lo={w("soft")}
        hi={w("fit")}
        min={-9}
        max={9}
        value={Math.round((face.muscle ?? 0) * 10)}
        begin={p.begin}
        input={(v) => p.live(withFace(look, { ...face, muscle: v / 10 }))}
        end={p.end}
      />
      <Slider
        id="height"
        label={w("height")}
        lo={w("short")}
        hi={w("tall")}
        min={-8}
        max={8}
        value={heightNow(look)}
        begin={p.begin}
        input={(v) => p.live(withHeight(look, v))}
        end={p.end}
      />
      <Slider
        id="age"
        label={w("age")}
        lo={w("young")}
        hi={w("old")}
        min={0}
        max={9}
        value={Math.round((face.old ?? 0) * 9)}
        begin={p.begin}
        input={(v) => p.live(withFace(look, { ...face, old: v / 9 }))}
        end={p.end}
      />
    </div>
  );
}

function FacePage(p: PageProps) {
  const { look, sub, seed } = p;
  const face = faceOfLook(look, seed);
  if (sub === "premade") {
    const own = look.face === "";
    return (
      <div className="grid grid-cols-3 gap-2 pb-4">
        <button
          type="button"
          aria-pressed={own}
          data-cas-opt="own"
          className="gl-tile flex-col !justify-end"
          style={{ height: TILE + 22 }}
          onClick={() => p.change({ ...look, face: "" }, "face")}
        >
          <span className="absolute inset-x-0 top-0" style={{ height: TILE }}>
            <Thumb sheets={p.sheets} sheet={`${p.gender}|face`} item="own" px={TILE - 6} />
          </span>
          <span className="relative z-[1] w-full truncate px-1 pb-1.5 text-[11px] font-extrabold">
            {optName("premade", "own")}
          </span>
        </button>
        {Object.entries(premadeFaces(p.gender)).map(([k, v]) => {
          // (the whole face, their age and firmness kept: what's pictured is what's worn)
          const g = premadeFace(v, { old: face.old, muscle: face.muscle });
          const next = withFace(look, g);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={!own && next.face === look.face}
              data-cas-opt={k}
              className="gl-tile flex-col !justify-end"
              style={{ height: TILE + 22 }}
              onClick={() => p.change(next, "face")}
            >
              <span className="absolute inset-x-0 top-0" style={{ height: TILE }}>
                <Thumb sheets={p.sheets} sheet={`${p.gender}|face`} item={k} px={TILE - 6} />
              </span>
              <span className="relative z-[1] w-full truncate px-1 pb-1.5 text-[11px] font-extrabold">
                {optName("premade", k)}
              </span>
            </button>
          );
        })}
      </div>
    );
  }
  const region = sub as Region;
  const axes = REGIONS[region] ?? [];
  return (
    <div className="pb-4">
      <Label>{w("presets")}</Label>
      <div className="mb-4 grid grid-cols-3 gap-2">
        {Object.entries(REGION_PRESETS[region] ?? {}).map(([k, v]) => {
          // (as picked here, or as a premade face has it — its parts three quarters of the way)
          const on = [1, PREMADE_K].some((k) => axes.every((a) => Math.abs((face[a] ?? 0) - (v[a] ?? 0) * k) < 0.08));
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              data-cas-preset={k}
              className="gl-tile flex-col !justify-end"
              style={{ height: TILE + 22 }}
              onClick={() => {
                const g = { ...face };
                for (const a of axes) g[a] = v[a] ?? 0;
                p.change(withFace(look, g), "face");
              }}
            >
              {/* (plan 139: the part's shape pictured, as The Sims' tiles) */}
              <span className="absolute inset-x-0 top-0" style={{ height: TILE }}>
                <Thumb sheets={p.sheets} sheet={`${p.gender}|face-${region}`} item={k} px={TILE - 6} />
              </span>
              <span className="relative z-[1] w-full truncate px-1 pb-1.5 text-[11px] font-extrabold">
                {optName("preset", `${region}.${k}`)}
              </span>
            </button>
          );
        })}
      </div>
      <Label>{w("sliders")}</Label>
      {axes.map((a) => (
        <Slider
          key={a}
          id={a}
          label={optName("axis", a)}
          min={-FACE_REACH[a]}
          max={FACE_REACH[a]}
          value={Math.round((face[a] ?? 0) / 0.15)}
          begin={p.begin}
          input={(v) => p.live(withFace(look, { ...face, [a]: v * 0.15 }))}
          end={p.end}
        />
      ))}
    </div>
  );
}
// (every axis has a page: a check for the shared list growing)
void FACE_AXES;

// ── the outfits' strip (F6a) ──────────────────────────────────────────────────────────────────────────────────────
function Outfits(p: {
  outfits: Outfit[];
  cur: number;
  wear: (i: number) => void;
  add: () => void;
  remove: (i: number) => void;
  rename: (i: number, name: string) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <div
      className="gl-panel gl-pop absolute top-4 flex h-[60px] items-center gap-1.5 px-3"
      style={{ left: 500 }}
      data-cas-outfits
    >
      <span className="gl-lab mr-1 uppercase">{w("outfits")}</span>
      {p.outfits.map((o, i) =>
        editing === i ? (
          <input
            // biome-ignore lint/a11y/noAutofocus: the name just asked to be edited
            autoFocus
            // biome-ignore lint/suspicious/noArrayIndexKey: an outfit is its place in the list (names can repeat)
            key={`e${i}`}
            type="text"
            maxLength={24}
            defaultValue={o.name}
            aria-label={w("rename")}
            className="gl-field w-[130px]"
            onBlur={(e) => {
              p.rename(i, e.target.value);
              setEditing(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setEditing(null);
            }}
          />
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: an outfit is its place in the list (names can repeat)
          <span key={`o${i}`} className="relative inline-flex">
            <button
              type="button"
              aria-pressed={i === p.cur}
              data-cas-outfit={i}
              className="gl-btn gl-sm"
              title={w("rename")}
              onClick={() => p.wear(i)}
              onDoubleClick={() => setEditing(i)}
            >
              {o.name}
            </button>
            {i === p.cur && p.outfits.length > 1 && (
              <button
                type="button"
                aria-label={w("delete")}
                title={w("delete")}
                className="absolute -right-1.5 -top-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full text-[11px] font-black"
                style={{ background: "var(--glass-bad)", color: "white", border: "1.5px solid white" }}
                onClick={() => p.remove(i)}
              >
                ×
              </button>
            )}
          </span>
        ),
      )}
      {p.outfits.length < MAX_OUTFITS && (
        <button
          type="button"
          className="gl-btn gl-sm gl-round !w-[30px]"
          title={w("newOutfit")}
          data-cas-new-outfit
          onClick={p.add}
        >
          +
        </button>
      )}
    </div>
  );
}

// ── icons ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function Glyph({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
function Dice() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
      {[
        [8, 8],
        [16, 8],
        [12, 12],
        [8, 16],
        [16, 16],
      ].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" fill="currentColor" />
      ))}
    </svg>
  );
}
function Figure({ woman }: { woman: boolean }) {
  return (
    <svg viewBox="0 0 40 48" width="34" height="42" aria-hidden="true" fill="currentColor" opacity="0.85">
      <circle cx="20" cy="8" r="6" />
      {woman ? <path d="M13 16h14l5 18h-7v12h-10V34H8z" /> : <path d="M12 16h16l2 18h-5v12H15V34h-5z" />}
    </svg>
  );
}
function TabIcon({ tab }: { tab: Tab }) {
  const P: Record<Tab, ReactNode> = {
    body: <path d="M12 4a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7 11h10l-1 5h-2v5h-4v-5H8z" />,
    face: (
      <>
        <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="9" cy="10.5" r="1.2" />
        <circle cx="15" cy="10.5" r="1.2" />
        <path d="M8.5 14.5c1.8 2 5.2 2 7 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
    hair: <path d="M5 13c0-5 3-9 7-9s7 4 7 9c0 3-1 6-2 7-1-3-1-6-2-8-2 1-5 1-8 0-1 2-1 5-2 8-1-1-0-4 0-7z" />,
    clothes: <path d="M8 4l4 2 4-2 5 3-2 4-2-1v10H7V10l-2 1-2-4z" />,
    extras: <path d="M4 15c0-1 1-2 2-2h12c1 0 2 1 2 2v1H4zM7 13c0-4 2-7 5-7s5 3 5 7z" />,
  };
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true">
      {P[tab]}
    </svg>
  );
}
