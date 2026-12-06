"use client";

import type { ClientMessages } from "@yutopia/shared";
import { type CaseView, READINGS, readingText } from "@yutopia/shared/cases";
import { type PointerEvent as RPointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import s from "./mind.module.css";

// (plan 155 phase 4, F4b) The Mind Place's board as a real corkboard (desktop only): the four questions pinned across
// the top, what I've pinned below — dragged where I like (kept a case, this browser) —, red string from each linked pin
// to its question. Drag a card from the tray onto the cork to pin it; drag a pinned card onto a question to string it
// there (or click it, then "Link here"). The people still to ask, where they usually are, and a Find for each.

type Q = CaseView["questions"][number];
type XY = { x: number; y: number };

const PIN_W = 190;
const PIN_H = 64;
const TOP = 12;
const PINS_Y = 238;

/** A card's slight tilt, from its id */
const tilt = (id: string) => {
  let h = 3;
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) | 0;
  return (((h >>> 0) % 70) - 35) / 10;
};
const loadPos = (key: string): Record<string, XY> => {
  try {
    const j = window.localStorage.getItem(key);
    return j ? (JSON.parse(j) as Record<string, XY>) : {};
  } catch {
    return {};
  }
};
const savePos = (key: string, pos: Record<string, XY>) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(pos));
  } catch {}
};
const thud = () => {
  void import("@/world/case-sound").then((m) => m.pinThud());
};

const cut = (t: string) => (t.length > 26 ? `${t.slice(0, 25)}…` : t);
export function MindBoard({
  v,
  L,
  pt,
  canAct,
  sel,
  setSel,
  send,
  pinName,
  pinnable,
  question,
}: {
  v: CaseView;
  L: 0 | 1;
  pt: boolean;
  canAct: boolean;
  sel: string | null;
  setSel: (id: string | null) => void;
  send: (<K extends keyof ClientMessages>(type: K, msg: ClientMessages[K]) => void) | null;
  pinName: (id: string) => string;
  pinnable: string[];
  question: (q: Q, style: React.CSSProperties) => React.ReactNode;
}) {
  const cork = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const key = `mind-board:${v.id}`;
  const [pos, setPos] = useState<Record<string, XY>>(() => loadPos(key));
  const drag = useRef<{
    id: string;
    dx: number;
    dy: number;
    x0: number;
    y0: number;
    moved: boolean;
    tray: boolean;
  } | null>(null);
  const [ghost, setGhost] = useState<{ id: string; x: number; y: number } | null>(null);
  const [hotQ, setHotQ] = useState<string | null>(null);
  // (plan 172 phase 5) joining: the first card picked ("join"), then the pair to be read
  const [join, setJoin] = useState<string | null>(null);
  const [pair, setPair] = useState<[string, string] | null>(null);
  const open = v.stage === "open";

  useLayoutEffect(() => {
    const el = cork.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  useEffect(() => setPos(loadPos(key)), [key]);

  const qW = Math.max(150, size.w / 4 - 14);
  const qAt = (i: number): XY => ({ x: 7 + i * (size.w / 4), y: TOP });
  /** a pin's place: where it was dragged, else the next free slot of a grid below the questions */
  const pinAt = (id: string, i: number): XY => {
    const p = pos[id];
    if (p) return { x: p.x * size.w, y: p.y * size.h };
    const cols = Math.max(1, Math.floor((size.w - 10) / (PIN_W + 16)));
    return { x: 10 + (i % cols) * (PIN_W + 16), y: PINS_Y + Math.floor(i / cols) * (PIN_H + 30) };
  };
  const clamp = (p: XY): XY => ({
    x: Math.max(0, Math.min(size.w - PIN_W, p.x)),
    y: Math.max(TOP, Math.min(size.h - PIN_H, p.y)),
  });
  const local = (e: { clientX: number; clientY: number }): XY => {
    const r = cork.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  /** the question under a point (the board's own coords) */
  const qUnder = (p: XY): Q | null => {
    for (let i = 0; i < v.questions.length; i++) {
      const a = qAt(i);
      const el = cork.current?.querySelector<HTMLElement>(`[data-mind-q="${v.questions[i].id}"]`);
      const h = el?.offsetHeight ?? 160;
      if (p.x >= a.x && p.x <= a.x + qW && p.y >= a.y && p.y <= a.y + h) return v.questions[i];
    }
    return null;
  };

  const down = (e: RPointerEvent, id: string, tray: boolean) => {
    if (!canAct || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    const p = local(e);
    const at = tray ? p : pinAt(id, v.pins.indexOf(id));
    drag.current = { id, dx: p.x - at.x, dy: p.y - at.y, x0: e.clientX, y0: e.clientY, moved: false, tray };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
    d.moved = true;
    const p = local(e);
    const at = clamp({ x: p.x - d.dx, y: p.y - d.dy });
    if (d.tray) setGhost({ id: d.id, x: p.x - PIN_W / 2, y: p.y - 14 });
    else setPos((was) => ({ ...was, [d.id]: { x: at.x / size.w, y: at.y / size.h } }));
    const q = d.tray ? null : qUnder(p);
    setHotQ(q && !q.answered && !q.links.includes(d.id) ? q.id : null);
  };
  const up = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setGhost(null);
    setHotQ(null);
    if (!d) return;
    const p = local(e);
    if (!d.moved) {
      if (d.tray) return;
      // (joining: the second card clicked makes the pair)
      if (join && join !== d.id && v.pins.includes(join)) {
        setPair([join, d.id]);
        setJoin(null);
        return;
      }
      setSel(sel === d.id ? null : d.id);
      return;
    }
    if (d.tray) {
      // (dropped on the cork: pinned where it fell)
      if (p.x < 0 || p.y < 0 || p.x > size.w || p.y > size.h) return;
      const at = clamp({ x: p.x - PIN_W / 2, y: p.y - 14 });
      const next = { ...pos, [d.id]: { x: at.x / size.w, y: at.y / size.h } };
      setPos(next);
      savePos(key, next);
      send?.("case:pin", { id: d.id, on: true });
      thud();
      return;
    }
    savePos(key, pos);
    const q = qUnder(p);
    if (q && open && !q.answered && !q.links.includes(d.id)) {
      send?.("case:link", { q: q.id, id: d.id, on: true });
      thud();
      // (the card back where it was picked up from, beside its string)
      setPos((was) => {
        const n = { ...was };
        const back = clamp({ x: p.x - d.dx, y: PINS_Y + 10 });
        n[d.id] = { x: back.x / size.w, y: back.y / size.h };
        savePos(key, n);
        return n;
      });
    }
  };

  // the strings: a pin's head to its question's, sagging
  const strings: { k: string; d: string; hot: boolean }[] = [];
  v.questions.forEach((q, qi) => {
    const a = qAt(qi);
    for (const id of q.links) {
      const i = v.pins.indexOf(id);
      if (i < 0) continue;
      const b = pinAt(id, i);
      const x1 = b.x + PIN_W / 2;
      const y1 = b.y + 2;
      const x2 = a.x + qW / 2;
      const y2 = a.y + 2;
      const mx = (x1 + x2) / 2;
      const my = Math.max(y1, y2) + Math.min(60, Math.abs(x2 - x1) * 0.12 + 18);
      strings.push({ k: `${q.id}:${id}`, d: `M${x1},${y1} Q${mx},${my} ${x2},${y2}`, hot: sel === id });
    }
  });
  const witnesses = v.people.filter((p) => p.role === "witness" && p.says.some((q) => !q.a));
  const findWay = (p: CaseView["people"][number]) => {
    if (!p.at) return;
    document.dispatchEvent(new CustomEvent("case:way", { detail: { x: p.at.x, y: p.at.y, name: p.name } }));
  };

  return (
    <div className={s.body} onPointerMove={move} onPointerUp={up}>
      {/* the tray: what could be pinned; the people still to ask */}
      <div className={s.col} style={{ width: 250, flexShrink: 0 }}>
        <div className={s.lane}>{pt ? "Para fixar" : "To pin"}</div>
        {pinnable.length === 0 && (
          <div className={`${s.card} ${s.dark}`}>
            {pt ? "Nada novo. Ache pistas, ouça as pessoas." : "Nothing new. Find clues, hear people out."}
          </div>
        )}
        {pinnable.map((id) => (
          <div
            key={id}
            className={`${s.card} ${s.dark} ${s.grab}`}
            onPointerDown={(e) => down(e, id, true)}
            data-mind-tray={id}
          >
            <div>{pinName(id)}</div>
            <div className={s.row}>
              <button
                type="button"
                className={s.btn}
                style={{ color: "#f3d27a", borderColor: "rgba(243,210,122,.4)" }}
                onClick={() => {
                  send?.("case:pin", { id, on: true });
                  thud();
                }}
                disabled={!canAct}
                data-mind-pinit={id}
              >
                {pt ? "Fixar" : "Pin"}
              </button>
              <span style={{ fontSize: 11, opacity: 0.6 }}>{pt ? "ou arraste ao quadro" : "or drag it on"}</span>
            </div>
          </div>
        ))}
        {witnesses.length > 0 && <div className={s.lane}>{pt ? "Ainda por ouvir" : "Still to hear"}</div>}
        {witnesses.map((p) => (
          <div key={p.npc} className={`${s.card} ${s.dark}`} data-mind-find={p.npc}>
            <div className={s.name}>{p.name}</div>
            {p.at?.usual && <div className={s.note}>{p.at.usual[L]}</div>}
            {p.at && (
              <div className={s.row}>
                <button type="button" className={s.btn} style={{ color: "#f3d27a" }} onClick={() => findWay(p)}>
                  {pt ? "Encontrar" : "Find"}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {/* the cork */}
      <div ref={cork} className={s.cork} data-mind-cork="">
        <svg className={s.strings} width={size.w} height={size.h} aria-hidden="true">
          {strings.map((t) => (
            <path key={t.k} d={t.d} className={t.hot ? s.stringHot : s.stringLine} data-mind-string={t.k} />
          ))}
        </svg>
        {v.questions.map((q, i) => {
          const a = qAt(i);
          return (
            <div
              key={q.id}
              style={{ position: "absolute", left: a.x, top: a.y, width: qW }}
              className={hotQ === q.id ? s.hot : ""}
            >
              {question(q, {})}
            </div>
          );
        })}
        {v.pins.map((id, i) => {
          const a = pinAt(id, i);
          return (
            <div
              key={id}
              className={`${s.card} ${s.pin} ${sel === id || join === id ? s.sel : ""}`}
              style={{ left: a.x, top: a.y, width: PIN_W, transform: `rotate(${tilt(id)}deg)` }}
              onPointerDown={(e) => down(e, id, false)}
              data-mind-pin={id}
            >
              <div className={s.pinText}>{pinName(id)}</div>
              {sel === id && open && v.pins.length > 1 && (
                <button
                  type="button"
                  className={s.btn}
                  style={{ fontSize: 11, marginTop: 2 }}
                  onClick={() => {
                    setJoin(id);
                    setSel(null);
                  }}
                  disabled={!canAct}
                  data-mind-join={id}
                >
                  {pt ? "Unir a outro…" : "Join to another…"}
                </button>
              )}
              <button
                type="button"
                className={s.unpin}
                onClick={() => {
                  if (sel === id) setSel(null);
                  send?.("case:pin", { id, on: false });
                }}
                disabled={!canAct}
                title={pt ? "Soltar" : "Unpin"}
              >
                ×
              </button>
            </div>
          );
        })}
        {ghost && (
          <div
            className={`${s.card} ${s.pin}`}
            style={{ left: ghost.x, top: ghost.y, width: PIN_W, opacity: 0.8, pointerEvents: "none" }}
          >
            <div className={s.pinText}>{pinName(ghost.id)}</div>
          </div>
        )}
        {(join || pair) && (
          <div
            className={`${s.card} ${s.dark}`}
            style={{ position: "absolute", left: 10, bottom: 34, maxWidth: 420, zIndex: 5 }}
            data-mind-concl=""
          >
            {join && <div>{pt ? "Clique no outro cartão para unir." : "Click the other card to join them."}</div>}
            {pair && (
              <>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  {pinName(pair[0])} + {pinName(pair[1])}
                </div>
                {READINGS.map((r, i) => (
                  <button
                    // biome-ignore lint/suspicious/noArrayIndexKey: the three readings, fixed
                    key={i}
                    type="button"
                    className={s.btn}
                    style={{ display: "block", marginTop: 4, textAlign: "left" }}
                    onClick={() => {
                      send?.("case:conclude", { a: pair[0], b: pair[1], r: i });
                      thud();
                      setPair(null);
                    }}
                    disabled={!canAct}
                    data-mind-reading={i}
                  >
                    {readingText(i, cut(pinName(pair[0])), cut(pinName(pair[1])))[L] || r[L]}
                  </button>
                ))}
              </>
            )}
            <button
              type="button"
              className={s.btn}
              style={{ marginTop: 6, opacity: 0.7 }}
              onClick={() => {
                setJoin(null);
                setPair(null);
              }}
            >
              {pt ? "Deixar" : "Never mind"}
            </button>
          </div>
        )}
        <div className={s.boardFoot}>
          {v.wrong > 0 && (
            <span className={`${s.chip} ${s.bad}`}>
              {pt ? `${v.wrong} ${v.wrong > 1 ? "erradas" : "errada"}` : `${v.wrong} wrong`}
            </span>
          )}
          {v.stretch > 0 && (
            <span
              className={s.chip}
              title={pt ? "Ligações que não sustentam a pergunta" : "Links that don't support the question"}
            >
              {pt
                ? `${v.stretch} ${v.stretch > 1 ? "ligações forçadas" : "ligação forçada"}`
                : `${v.stretch} stretch${v.stretch > 1 ? "es" : ""}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
