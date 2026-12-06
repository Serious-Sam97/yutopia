"use client";

import {
  CREATURE_KINDS,
  type CreatureKind,
  EV_NAME,
  WEAKNESS_NAME,
  WEAKS_OF,
  WRITTEN_TRAIL,
  type WrittenCase,
  warnWritten,
  writtenEvidence,
} from "@yutopia/shared/cases";
import { useEffect, useMemo, useRef, useState } from "react";
import { lang } from "@/lib/i18n";
import { hud, useHud } from "@/world/store";
import { useWorld } from "./ctx";
import s from "./mind.module.css";

// (plan 149 phase 5) God mode's case editor (admins; the server refuses the rest): a case written by hand — its people
// (cast NPCs by key, "vortex" for him), the creature, the scene and the lair, the five clues where they lie (who, what-a,
// what-b, where-a, weak — the generator's order) and what each says, the witness's three answers, the truth. "Here"
// takes the spot I'm at (God mode's camera's look on the land; on foot, my feet and floor). Kept (case:write), listed
// (case:written), deleted (case:unwrite). The draft survives the panel shut (Esc, walk to the next spot, open again).
// (plan 172 phase 14) Also: which of its creature's two weaknesses, a second lair, the trail's stretches past the tape,
// warnings as it's written, and a kept case test-played by its admin (unpaid, unrecorded).

const CLUE_ROLE: [string, string][] = [
  ["Who was taken (their thing)", "Quem foi levado (algo dele)"],
  ["What took them (its mark)", "O que levou (sua marca)"],
  ["What took them (another sign)", "O que levou (outro sinal)"],
  ["Where it went (its trail)", "Para onde foi (o rastro)"],
  ["What hurts it (the page)", "O que o fere (a página)"],
];

const blank = (): WrittenCase => ({
  id: "",
  on: false,
  title: "",
  brief: "",
  client: "vortex",
  clientName: "vortex",
  taken: "",
  takenName: "",
  witness: "",
  witnessName: "",
  creature: "hollow",
  scene: { x: 0, y: 0, level: 0 },
  lair: { x: 0, y: 0, level: 0, name: "" },
  decoys: ["", ""],
  clues: Array.from({ length: 5 }, () => ({ at: { x: 0, y: 0, level: 0, z: 0 }, text: "" })),
  says: { alibi: "", heard: "", lie: "" },
  truth: "",
});

// (kept while the chunk is: the panel shut to walk somewhere, opened again)
let draft: WrittenCase = blank();

export function CaseEditor(_: { objectId: string }) {
  const w = useWorld();
  const list = useHud((h) => h.caseWritten);
  const admin = useHud((h) => h.isAdmin);
  const [d, setD] = useState<WrittenCase>(draft);
  const pt = lang() === "pt";
  const close = () => hud.set({ panel: { kind: null } });
  const set = (next: WrittenCase) => {
    draft = next;
    setD(next);
  };

  // (plan 172 phase 14, the rest) drawn on the land while it's being written: the tape's ring, a marker a clue,
  // the lairs, the trail
  useEffect(() => {
    hud.set({ caseDraft: d });
  }, [d]);
  useEffect(() => () => hud.set({ caseDraft: null }), []);
  useEffect(() => {
    w?.send("case:written", {});
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        // (picking on the land: Esc ends the picking, the panel comes back)
        if (pickRef.current) return setPick(null);
        if (dragRef.current) return setDrag(false);
        hud.set({ panel: { kind: null } });
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [w]);

  // (plan 172, what was left) placed with the mouse: the panel steps aside, a click on the land puts the thing there
  // (`many`: each click another — the trail's stretches — till Esc)
  type Pt = { x: number; y: number; level: number };
  const [pick, setPick] = useState<{
    label: string;
    put: (cur: WrittenCase, q: Pt) => WrittenCase;
    many?: boolean;
  } | null>(null);
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    if (!pick) return;
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const at = w?.tp?.landUnder(e.clientX, e.clientY);
      if (!at) return;
      e.preventDefault();
      e.stopPropagation();
      const r = (n: number) => Math.round(n * 10) / 10;
      const next = pick.put(draft, { x: r(at.x), y: r(at.z), level: 0 });
      draft = next;
      setD(next);
      if (!pick.many) setPick(null);
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [pick, w]);

  // (plan 172, the limits) dragged on the land: the panel steps aside and every point the draft has drawn is a
  // handle — the nearest within reach is taken at the press, follows the pointer over the land, stays at the release
  const [drag, setDrag] = useState(false);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const [held, setHeld] = useState("");
  useEffect(() => {
    if (!drag) return;
    const r = (n: number) => Math.round(n * 10) / 10;
    type H = { name: string; x: number; y: number; put: (cur: WrittenCase, x: number, y: number) => WrittenCase };
    const handles = (c: WrittenCase): H[] => {
      const out: H[] = [
        { name: "scene", x: c.scene.x, y: c.scene.y, put: (k, x, y) => ({ ...k, scene: { ...k.scene, x, y } }) },
        { name: "lair", x: c.lair.x, y: c.lair.y, put: (k, x, y) => ({ ...k, lair: { ...k.lair, x, y } }) },
      ];
      if (c.lair2)
        out.push({
          name: "lair2",
          x: c.lair2.x,
          y: c.lair2.y,
          put: (k, x, y) => (k.lair2 ? { ...k, lair2: { ...k.lair2, x, y } } : k),
        });
      if (c.plant)
        out.push({
          name: "plant",
          x: c.plant.x,
          y: c.plant.y,
          put: (k, x, y) => (k.plant ? { ...k, plant: { ...k.plant, x, y } } : k),
        });
      c.clues.forEach((q, i) => {
        out.push({
          name: `clue ${i + 1}`,
          x: q.at.x,
          y: q.at.y,
          put: (k, x, y) => ({ ...k, clues: k.clues.map((o, j) => (j === i ? { ...o, at: { ...o.at, x, y } } : o)) }),
        });
      });
      (c.trail ?? []).forEach((q, i) => {
        out.push({
          name: `trail ${i + 1}`,
          x: q.x,
          y: q.y,
          put: (k, x, y) => ({ ...k, trail: (k.trail ?? []).map((o, j) => (j === i ? { x, y } : o)) }),
        });
      });
      return out;
    };
    let got: H | null = null;
    let raf = 0;
    let last: { x: number; y: number } | null = null;
    const move = () => {
      raf = 0;
      if (!got || !last) return;
      const at = w?.tp?.landUnder(last.x, last.y);
      if (!at) return;
      draft = got.put(draft, r(at.x), r(at.z));
      setD(draft);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const at = w?.tp?.landUnder(e.clientX, e.clientY);
      if (!at) return;
      // the reach grows with how far it's seen from (God mode's camera, far up)
      const reach = Math.max(2.5, (w?.tp?.god?.dist ?? 12) / 14);
      let best: H | null = null;
      let bd = reach;
      for (const h of handles(draft)) {
        const dd = Math.hypot(h.x - at.x, h.y - at.z);
        if (dd < bd) {
          bd = dd;
          best = h;
        }
      }
      if (!best) return;
      e.preventDefault();
      e.stopPropagation();
      got = best;
      setHeld(best.name);
    };
    const mv = (e: PointerEvent) => {
      if (!got) return;
      e.preventDefault();
      e.stopPropagation();
      last = { x: e.clientX, y: e.clientY };
      if (!raf) raf = requestAnimationFrame(move);
    };
    const up = (e: PointerEvent) => {
      if (!got) return;
      e.preventDefault();
      e.stopPropagation();
      last = { x: e.clientX, y: e.clientY };
      move();
      got = null;
      setHeld("");
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", mv, true);
    window.addEventListener("pointerup", up, true);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", mv, true);
      window.removeEventListener("pointerup", up, true);
    };
  }, [drag, w]);

  // (plan 172 phase 14) what's thin in it, as it's written
  const warns = useMemo(() => warnWritten(d), [d]);
  // the cast NPCs (key → name) for the pickers
  const cast = useMemo(() => {
    const out: { key: string; name: string }[] = [{ key: "vortex", name: "vortex" }];
    w?.room?.state.npcs?.forEach((n) => {
      if (n.id.startsWith("place:")) out.push({ key: n.id.slice(6), name: n.name || n.id.slice(6) });
    });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [w]);

  /** Where I am: God mode's camera's look (the land), else my feet */
  const here = (): { x: number; y: number; level: number } => {
    const r = (n: number) => Math.round(n * 10) / 10;
    if (w?.god?.on && !w.god.walking) {
      const at = w.god.lookingAt();
      return { x: r(at.x), y: r(at.z), level: 0 };
    }
    return { x: r(w?.me.x ?? 0), y: r(w?.me.y ?? 0), level: w?.level ?? 0 };
  };

  if (!admin)
    return (
      <div className={s.dim}>
        <div className={`${s.card} ${s.dark}`}>{pt ? "Só administradores." : "Admins only."}</div>
      </div>
    );

  const person = (role: "client" | "taken" | "witness", label: string) => {
    const nameKey = `${role}Name` as "clientName" | "takenName" | "witnessName";
    return (
      <label style={lab}>
        <span style={cap}>{label}</span>
        <select
          style={inp}
          value={d[role]}
          onChange={(e) => {
            const c = cast.find((q) => q.key === e.target.value);
            set({ ...d, [role]: e.target.value, [nameKey]: c?.name ?? e.target.value });
          }}
          data-case-ed={role}
        >
          <option value="">—</option>
          {cast.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name} ({c.key})
            </option>
          ))}
        </select>
      </label>
    );
  };
  const spot = (
    p: { x: number; y: number; level: number },
    put: (q: { x: number; y: number; level: number }) => void,
    onLand?: { label: string; put: (cur: WrittenCase, q: Pt) => WrittenCase },
  ) => (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12 }}>
      <code style={{ opacity: 0.8 }}>
        {p.x.toFixed(1)}, {p.y.toFixed(1)} · {pt ? "andar" : "floor"} {p.level}
      </code>
      <button type="button" className={s.btn} style={dk} onClick={() => put(here())}>
        {pt ? "Aqui" : "Here"}
      </button>
      {onLand && (
        <button type="button" className={s.btn} style={dk} onClick={() => setPick(onLand)} data-case-pick="">
          {pt ? "No terreno…" : "On the land…"}
        </button>
      )}
    </span>
  );

  if (drag)
    return (
      <div
        style={{
          position: "fixed",
          top: 14,
          left: "50%",
          transform: "translateX(-50%)",
          padding: "8px 14px",
          borderRadius: 8,
          background: "rgba(24,18,12,.9)",
          color: "#f1e6d2",
          fontSize: 13,
          pointerEvents: "none",
          zIndex: 50,
        }}
        data-case-dragging={held}
      >
        {pt
          ? `Arraste um marco no terreno${held ? ` — ${held}` : ""} · Esc volta`
          : `Drag a marker on the land${held ? ` — ${held}` : ""} · Esc goes back`}
      </div>
    );
  if (pick)
    return (
      <div
        style={{
          position: "fixed",
          top: 14,
          left: "50%",
          transform: "translateX(-50%)",
          padding: "8px 14px",
          borderRadius: 8,
          background: "rgba(24,18,12,.9)",
          color: "#f1e6d2",
          fontSize: 13,
          pointerEvents: "none",
          zIndex: 50,
        }}
        data-case-picking=""
      >
        {pt
          ? `${pick.label}: clique no terreno${pick.many ? " (cada clique, mais um)" : ""} · Esc volta`
          : `${pick.label}: click the land${pick.many ? " (each click another)" : ""} · Esc goes back`}
      </div>
    );

  return (
    <div className={s.dim} data-case-editor="">
      <div className={s.frame} style={{ background: "rgba(24,18,12,.96)" }}>
        <div className={s.head}>
          <div>
            <div className={s.sub}>{pt ? "Modo Deus · casos escritos" : "God mode · written cases"}</div>
            <div className={s.title}>{d.id ? `${d.title || "…"} (${d.id})` : pt ? "Um caso novo" : "A new case"}</div>
          </div>
          <div className={s.tabs}>
            <button type="button" className={s.tab} onClick={() => setDrag(true)} data-case-drag="">
              {pt ? "Arrastar no terreno…" : "Drag on the land…"}
            </button>
            <button type="button" className={s.tab} onClick={() => set(blank())}>
              {pt ? "Novo" : "New"}
            </button>
            <button
              type="button"
              className={`${s.tab} ${s.on}`}
              onClick={() => w?.send("case:write", { case: d })}
              data-case-ed-keep=""
            >
              {pt ? "Guardar" : "Keep"}
            </button>
            <button type="button" className={`${s.tab} ${s.close}`} onClick={close}>
              Esc
            </button>
          </div>
        </div>
        <div className={s.body}>
          {/* the cases kept */}
          <div className={s.col} style={{ width: 240, flexShrink: 0 }}>
            <div className={s.lane} style={{ color: "#f1e7cf" }}>
              {pt ? "Guardados" : "Kept"} · {list?.length ?? "…"}
            </div>
            {(list ?? []).map((c) => (
              <div key={c.id} className={`${s.card} ${s.dark} ${c.id === d.id ? s.sel : ""}`} data-case-ed-item={c.id}>
                <div>{c.title}</div>
                <div style={{ fontSize: 11, opacity: 0.7 }}>
                  {c.creature} · {c.on ? (pt ? "ativo" : "on") : pt ? "desligado" : "off"}
                </div>
                <div className={s.row}>
                  <button type="button" className={s.btn} style={dk} onClick={() => set(structuredClone(c))}>
                    {pt ? "Editar" : "Edit"}
                  </button>
                  {/* (plan 172 phase 14) run it for me alone: unpaid, unrecorded */}
                  <button
                    type="button"
                    className={s.btn}
                    style={dk}
                    onClick={() => {
                      w?.send("case:testplay", { id: c.id });
                      close();
                    }}
                    data-case-ed-test={c.id}
                  >
                    {pt ? "Testar" : "Test-play"}
                  </button>
                  <button
                    type="button"
                    className={s.btn}
                    style={{ ...dk, color: "#f2a59b" }}
                    onClick={() => {
                      if (window.confirm(pt ? `Apagar “${c.title}”?` : `Delete “${c.title}”?`))
                        w?.send("case:unwrite", { id: c.id });
                    }}
                  >
                    {pt ? "Apagar" : "Delete"}
                  </button>
                </div>
              </div>
            ))}
          </div>
          {/* the case */}
          <div className={s.col} style={{ flex: 1 }}>
            <div style={grid}>
              <label style={{ ...lab, gridColumn: "1 / -1" }}>
                <span style={cap}>{pt ? "Título" : "Title"}</span>
                <input
                  style={inp}
                  value={d.title}
                  maxLength={80}
                  onChange={(e) => set({ ...d, title: e.target.value })}
                />
              </label>
              <label style={{ ...lab, gridColumn: "1 / -1" }}>
                <span style={cap}>{pt ? "O pedido do cliente" : "The client's words"}</span>
                <textarea
                  style={inp}
                  rows={2}
                  value={d.brief}
                  maxLength={400}
                  onChange={(e) => set({ ...d, brief: e.target.value })}
                />
              </label>
              {person("client", pt ? "Cliente" : "Client")}
              {person("taken", pt ? "Levado" : "Taken")}
              {person("witness", pt ? "Testemunha" : "Witness")}
              <label style={lab}>
                <span style={cap}>{pt ? "Criatura" : "Creature"}</span>
                <select
                  style={inp}
                  value={d.creature}
                  onChange={(e) => set({ ...d, creature: e.target.value as CreatureKind })}
                >
                  {CREATURE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              <div style={lab}>
                <span style={cap}>{pt ? "Cena" : "Scene"}</span>
                {spot(d.scene, (q) => set({ ...d, scene: q }), {
                  label: pt ? "A cena" : "The scene",
                  put: (cur, q) => ({ ...cur, scene: q }),
                })}
              </div>
              <label style={lab}>
                <span style={cap}>{pt ? "Toca (nome e lugar)" : "Lair (name and spot)"}</span>
                <input
                  style={inp}
                  value={d.lair.name}
                  maxLength={60}
                  onChange={(e) => set({ ...d, lair: { ...d.lair, name: e.target.value } })}
                />
                {spot(d.lair, (q) => set({ ...d, lair: { ...q, name: d.lair.name } }), {
                  label: pt ? "O covil" : "The lair",
                  put: (cur, q) => ({ ...cur, lair: { ...q, name: cur.lair.name } }),
                })}
              </label>
              <label style={lab}>
                <span style={cap}>{pt ? "Lugares falsos (2)" : "Decoy places (2)"}</span>
                <input
                  style={inp}
                  value={d.decoys[0]}
                  maxLength={60}
                  onChange={(e) => set({ ...d, decoys: [e.target.value, d.decoys[1]] })}
                />
                <input
                  style={inp}
                  value={d.decoys[1]}
                  maxLength={60}
                  onChange={(e) => set({ ...d, decoys: [d.decoys[0], e.target.value] })}
                />
              </label>
              <label style={{ ...lab, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input type="checkbox" checked={d.on} onChange={(e) => set({ ...d, on: e.target.checked })} />
                <span>{pt ? "Ativo: os clientes trazem" : "On: the clients bring it"}</span>
              </label>
            </div>
            <div className={s.lane} style={{ color: "#f1e7cf" }}>
              {pt ? "As cinco pistas" : "The five clues"}
            </div>
            {d.clues.map((c, i) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: the five clues are fixed slots
                key={i}
                style={grid}
              >
                <label style={lab}>
                  <span style={cap}>{CLUE_ROLE[i][pt ? 1 : 0]}</span>
                  {spot(
                    c.at,
                    (q) => {
                      const clues = d.clues.slice();
                      clues[i] = { ...c, at: { ...q, z: c.at.z } };
                      set({ ...d, clues });
                    },
                    {
                      label: CLUE_ROLE[i][pt ? 1 : 0],
                      put: (cur, q) => ({
                        ...cur,
                        clues: cur.clues.map((k, j) => (j === i ? { ...k, at: { ...q, z: k.at.z } } : k)),
                      }),
                    },
                  )}
                  <span style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}>
                    {pt ? "altura (m)" : "height (m)"}
                    <input
                      style={{ ...inp, width: 70 }}
                      type="number"
                      step={0.1}
                      min={0}
                      max={3}
                      value={c.at.z}
                      onChange={(e) => {
                        const clues = d.clues.slice();
                        clues[i] = { ...c, at: { ...c.at, z: Number(e.target.value) || 0 } };
                        set({ ...d, clues });
                      }}
                    />
                  </span>
                </label>
                <label style={lab}>
                  <span style={cap}>
                    {pt ? "O que diz (vazio: o do gerador)" : "What it says (empty: the generator's)"}
                  </span>
                  <textarea
                    style={inp}
                    rows={2}
                    maxLength={400}
                    value={c.text}
                    onChange={(e) => {
                      const clues = d.clues.slice();
                      clues[i] = { ...c, text: e.target.value };
                      set({ ...d, clues });
                    }}
                  />
                </label>
              </div>
            ))}
            <div className={s.lane} style={{ color: "#f1e7cf" }}>
              {pt ? "A testemunha (vazio: o do gerador)" : "The witness (empty: the generator's)"}
            </div>
            <div style={grid}>
              {(
                [
                  ["alibi", pt ? "Onde estava (verdade)" : "Where they were (true)"],
                  ["heard", pt ? "O que ouviu (verdade)" : "What they heard (true)"],
                  [
                    "lie",
                    pt ? "A mentira (a pista 'para onde foi' prova)" : "The lie (the 'where it went' clue proves it)",
                  ],
                ] as const
              ).map(([k, label]) => (
                <label key={k} style={lab}>
                  <span style={cap}>{label}</span>
                  <textarea
                    style={inp}
                    rows={2}
                    maxLength={300}
                    value={d.says[k]}
                    onChange={(e) => set({ ...d, says: { ...d.says, [k]: e.target.value } })}
                  />
                </label>
              ))}
              {/* (plan 172 phase 14) what hurts it, where it goes if it wins, its trail past the tape */}
              <label style={lab}>
                <span style={cap}>{pt ? "O que a fere" : "What hurts it"}</span>
                <select
                  style={inp}
                  value={d.weak ?? ""}
                  onChange={(e) => set({ ...d, weak: (e.target.value || undefined) as WrittenCase["weak"] })}
                  data-case-weak=""
                >
                  <option value="">{pt ? "(a da criatura)" : "(the creature's own)"}</option>
                  {WEAKS_OF[d.creature].map((k) => (
                    <option key={k} value={k}>
                      {WEAKNESS_NAME[k][pt ? 1 : 0]}
                    </option>
                  ))}
                </select>
              </label>
              {/* (plan 172, what was left) laid as the matrix: two kinds of evidence, a false trace to call */}
              <div style={lab} data-case-matrix="">
                <span style={cap}>{pt ? "Matriz de evidências" : "Evidence matrix"}</span>
                <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={!!d.matrix}
                    onChange={(e) =>
                      set({
                        ...d,
                        matrix: e.target.checked || undefined,
                        plant: e.target.checked ? d.plant : undefined,
                      })
                    }
                  />
                  {(() => {
                    const ev = writtenEvidence(d.creature);
                    const n = (e: typeof ev.a) => EV_NAME[e][pt ? 1 : 0];
                    return pt
                      ? `pistas 2 e 3: ${n(ev.a)} + ${n(ev.b)}; falso: ${n(ev.plant)}`
                      : `clues 2 and 3: ${n(ev.a)} + ${n(ev.b)}; false: ${n(ev.plant)}`;
                  })()}
                </label>
                {d.matrix &&
                  (d.plant ? (
                    <>
                      {spot(d.plant, (q) => set({ ...d, plant: q }), {
                        label: pt ? "O vestígio falso" : "The false trace",
                        put: (cur, q) => ({ ...cur, plant: q }),
                      })}
                      <button
                        type="button"
                        className={s.btn}
                        style={dk}
                        onClick={() => set({ ...d, plant: undefined })}
                      >
                        {pt ? "Tirar" : "Remove"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={s.btn}
                      style={dk}
                      onClick={() => set({ ...d, plant: here() })}
                      data-case-plant=""
                    >
                      {pt ? "Vestígio falso aqui" : "False trace here"}
                    </button>
                  ))}
              </div>
              <div style={lab}>
                <span style={cap}>
                  {pt ? "Segundo covil (o 1º lugar falso)" : "Second lair (the first decoy's place)"}
                </span>
                {d.lair2 ? (
                  <>
                    {spot(d.lair2, (q) => set({ ...d, lair2: q }), {
                      label: pt ? "O segundo covil" : "The second lair",
                      put: (cur, q) => ({ ...cur, lair2: q }),
                    })}
                    <button type="button" className={s.btn} style={dk} onClick={() => set({ ...d, lair2: undefined })}>
                      {pt ? "Tirar" : "Remove"}
                    </button>
                  </>
                ) : (
                  <button type="button" className={s.btn} style={dk} onClick={() => set({ ...d, lair2: here() })}>
                    {pt ? "Pôr aqui" : "Set it here"}
                  </button>
                )}
              </div>
              <div style={{ ...lab, gridColumn: "1 / -1" }}>
                <span style={cap}>
                  {pt
                    ? `O rastro além da fita (${(d.trail ?? []).length}/${WRITTEN_TRAIL})`
                    : `The trail past the tape (${(d.trail ?? []).length}/${WRITTEN_TRAIL})`}
                </span>
                <div className={s.row}>
                  {(d.trail ?? []).map((t, i) => (
                    <button
                      // biome-ignore lint/suspicious/noArrayIndexKey: stretches in the order laid
                      key={i}
                      type="button"
                      className={s.chip}
                      title={pt ? "Tirar este trecho" : "Remove this stretch"}
                      onClick={() => set({ ...d, trail: (d.trail ?? []).filter((_, j) => j !== i) })}
                    >
                      {i + 1}: {Math.round(t.x)}, {Math.round(t.y)} ×
                    </button>
                  ))}
                  {(d.trail ?? []).length < WRITTEN_TRAIL && (
                    <button
                      type="button"
                      className={s.btn}
                      style={dk}
                      onClick={() => {
                        const h = here();
                        set({ ...d, trail: [...(d.trail ?? []), { x: h.x, y: h.y }] });
                      }}
                      data-case-trail-add=""
                    >
                      {pt ? "Trecho aqui" : "A stretch here"}
                    </button>
                  )}
                  {(d.trail ?? []).length < WRITTEN_TRAIL && (
                    <button
                      type="button"
                      className={s.btn}
                      style={dk}
                      onClick={() =>
                        setPick({
                          label: pt ? "O rastro" : "The trail",
                          many: true,
                          put: (cur, q) =>
                            (cur.trail ?? []).length < WRITTEN_TRAIL
                              ? { ...cur, trail: [...(cur.trail ?? []), { x: q.x, y: q.y }] }
                              : cur,
                        })
                      }
                      data-case-trail-pick=""
                    >
                      {pt ? "Trechos no terreno…" : "Stretches on the land…"}
                    </button>
                  )}
                </div>
              </div>
              {warns.length > 0 && (
                <div style={{ ...lab, gridColumn: "1 / -1", color: "#e0a35a" }} data-case-warns="">
                  {warns.map((x) => (
                    <div key={x[0]}>⚠ {x[pt ? 1 : 0]}</div>
                  ))}
                </div>
              )}
              <label style={{ ...lab, gridColumn: "1 / -1" }}>
                <span style={cap}>{pt ? "A verdade (o relatório)" : "The truth (the write-up)"}</span>
                <textarea
                  style={inp}
                  rows={3}
                  maxLength={600}
                  value={d.truth}
                  onChange={(e) => set({ ...d, truth: e.target.value })}
                />
              </label>
            </div>
          </div>
        </div>
        <div className={s.foot}>
          {pt
            ? "“Aqui” pega onde a câmera do Modo Deus olha (ou seus pés, andando). Esc fecha — o rascunho fica."
            : "“Here” takes where God mode's camera looks (or your feet, on foot). Esc closes — the draft stays."}
        </div>
      </div>
    </div>
  );
}

const grid = { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 } as const;
const lab = { display: "flex", flexDirection: "column", gap: 4, fontSize: 13 } as const;
const cap = { fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", opacity: 0.7 } as const;
const inp = {
  background: "rgba(255,255,255,.06)",
  color: "#f1e7cf",
  border: "1px solid rgba(241,231,207,.25)",
  borderRadius: 3,
  padding: "6px 8px",
  font: "400 13px/1.35 var(--f-sans)",
} as const;
const dk = { color: "#f3d27a", borderColor: "rgba(243,210,122,.4)" } as const;
