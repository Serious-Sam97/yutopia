"use client";

import {
  type CaseView,
  CREATURE_KINDS,
  CREATURES,
  EV_NAME,
  EV_OF,
  EVIDENCE,
  GRADE_PART_NAME,
  HURT_BY,
  READINGS,
  readingText,
  type Verdict,
  WEAKNESS_NAME,
  WEAKNESSES,
  WEAKS_OF,
  type Weakness,
} from "@yutopia/shared/cases";
import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useRef, useState } from "react";
import { lang } from "@/lib/i18n";
import { caseProgress, GRADE_TINT, stageName } from "@/world/case-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "./ctx";
import { MindBoard } from "./MindBoard";
import { MindTable } from "./MindTable";
import s from "./mind.module.css";

// (plan 172 phase 1, the rest) A found thing in the hand — turned with the mouse, the wheel nearer — or under the
// glass: a round, close view moved over it (tp/clue-peek.ts, loaded when shown).
function InHand({ prop, lens }: { prop: string; lens: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let stop: (() => void) | null = null;
    let dead = false;
    void import("@/world/tp/clue-peek").then((m) => {
      if (!dead) stop = m.peek(cv, prop, lens ? { lens: true } : { hand: true });
    });
    return () => {
      dead = true;
      stop?.();
    };
  }, [prop, lens]);
  return (
    <canvas
      ref={ref}
      data-mind-hand={lens ? "lens" : "hand"}
      style={{
        width: lens ? 190 : 230,
        height: lens ? 190 : 170,
        display: "block",
        margin: "8px auto 2px",
        cursor: "grab",
        touchAction: "none",
        borderRadius: lens ? "50%" : 6,
        background: lens ? "radial-gradient(circle, #f4efe2 55%, #b9b09a 100%)" : "rgba(0,0,0,0.18)",
        boxShadow: lens ? "0 0 0 7px #2c2620, 0 0 0 9px #8a7a55, 0 6px 18px rgba(0,0,0,.5)" : "none",
      }}
    />
  );
}

// (plan 149) The Mind Place (J; AW2's): the room dimmed, my case's board in a walnut frame. Board: the pins (clues found,
// statements heard) and the four questions — a pin picked, then "link" on a question strings it there; an answer
// tried once enough's linked (the server says if not). Notebook: the clues (what each says, photographed or not) and the
// people (asked — beside them —, judged Truth/Doubt/Lie, a lie with its proof: a clue found). Profiles: who's in it,
// the creature once it's named. Write-up: the truth, once won.
// (plan 155) The board is a corkboard (MindBoard.tsx); a misjudged lie pressed again once; where the people usually are
// and a Find; every creature's lore till "What took them?" is answered, how it's hurt once "What hurts it?" is, a
// weakness checklist; the write-up graded A–D with its breakdown, "File it" to close the case.
// objectId "wall": the War Room's wall — whoever's case is up there, worked by any detective in the room (the server's
// caseFor: my own case first, so with one of my own I only look at someone else's); "notebook": opens on the notebook.

type Tab = "board" | "notebook" | "profiles" | "write" | "table";
type Says = CaseView["people"][number]["says"][number];

export function MindPlace({ objectId }: { objectId: string }) {
  const w = useWorld();
  const mineCase = useHud((h) => h.case);
  const wallCase = useHud((h) => h.caseWall);
  const wall = objectId === "wall";
  const v = wall ? wallCase : mineCase;
  const [tab, setTab] = useState<Tab>(objectId === "notebook" ? "notebook" : "board");
  const [inHand, setInHand] = useState<{ id: string; lens: boolean } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [proofFor, setProofFor] = useState<string | null>(null);
  // (plan 172, what was left) an account told claim by claim: which one the lie called points at
  const [claim, setClaim] = useState(0);
  const [ruled, setRuled] = useState<Set<Weakness>>(() => new Set());
  const pt = lang() === "pt";
  const L = pt ? 1 : 0;
  const close = () => hud.set({ panel: { kind: null } });
  const send = w ? w.send.bind(w) : null;
  // (on the wall: acted on only if it's mine, or I've none of my own — the server works my own first)
  const canAct = !!v && (!wall || !mineCase || mineCase.id === v.id);
  const me = w?.room?.state.players.get(w.room.sessionId);
  const myUid = me?.uid ?? -1;
  const inWarRoom = !!w && w.level === w.homeFloor() && me?.area === "war-room";

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === "Escape" || e.code === "KeyJ") {
        e.preventDefault();
        hud.set({ panel: { kind: null } });
      } else if (e.code === "Digit1") setTab("board");
      else if (e.code === "Digit2") setTab("notebook");
      else if (e.code === "Digit3") setTab("profiles");
      else if (e.code === "Digit4") setTab("write");
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // ── the wall bare (or no case at all) ──
  if (!v)
    return (
      <div className={s.dim} data-mind={wall ? "wall" : "none"}>
        <div className={s.frame} style={{ height: "auto", width: "min(560px, 92vw)" }}>
          <div className={s.head}>
            <div>
              <div className={s.sub}>
                {wall ? (pt ? "Sala de Guerra" : "The War Room") : pt ? "Palácio da Mente" : "Mind Place"}
              </div>
              <div className={s.title}>
                {wall ? (pt ? "A parede está vazia" : "The wall is bare") : pt ? "Nenhum caso" : "No case"}
              </div>
            </div>
            <button type="button" className={`${s.tab} ${s.close}`} onClick={close}>
              Esc
            </button>
          </div>
          <div className={s.body} style={{ flexDirection: "column" }}>
            <div className={`${s.card} ${s.dark}`}>
              {wall
                ? pt
                  ? "Ponha seu caso na parede e os detetives na sala trabalham nele com você."
                  : "Put your case on the wall and the detectives in the room work it with you."
                : pt
                  ? "Em serviço, os clientes do escritório trazem casos."
                  : "On duty, the office's clients bring cases."}
              {wall && mineCase && (
                <div className={s.row}>
                  <button
                    type="button"
                    className={`${s.btn} ${s.tab} ${s.on}`}
                    onClick={() => send?.("case:wall", { on: true })}
                    data-mind-wall-up=""
                  >
                    {pt ? "Pôr meu caso na parede" : "Put my case up"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );

  const heard = (x: Says) => !!x.a;
  const pinName = (id: string): string => {
    // (plan 172 phase 5) a conclusion: its two cards, as read
    const k = v.concl?.find((q) => q.id === id);
    if (k) {
      const short = (t: string) => (t.length > 26 ? `${t.slice(0, 25)}…` : t);
      return READINGS[k.r] ? readingText(k.r, short(pinName(k.a)), short(pinName(k.b)))[L] : "";
    }
    const c = v.clues.find((q) => q.id === id);
    if (c) return c.name?.[L] ?? "?";
    for (const p of v.people) {
      const st = p.says.find((q) => q.id === id);
      if (st) return `${p.name}: “${st.a?.[L] ?? "…"}”`;
    }
    return id;
  };
  const pinnable = [
    ...v.clues.filter((c) => c.found).map((c) => c.id),
    ...v.people.flatMap((p) => p.says.filter(heard).map((q) => q.id)),
  ].filter((id) => !v.pins.includes(id));
  const found = v.clues.filter((c) => c.found);
  const left = v.clues.length - found.length;
  const open = v.stage === "open";

  const Tabs: [Tab, string][] = [
    ["board", pt ? "Quadro" : "Board"],
    ["notebook", pt ? "Caderno" : "Notebook"],
    ["profiles", pt ? "Perfis" : "Profiles"],
  ];
  if (v.truth) Tabs.push(["write", pt ? "Relatório" : "Write-up"]);
  // (plan 172 phase 6) the Tracking Room's map table: only in that room
  if (v.table) Tabs.push(["table", pt ? "Mesa do mapa" : "Map table"]);

  return (
    <div className={s.dim} data-mind={wall ? "wall" : tab} data-mind-case={v.id}>
      <div className={s.frame}>
        <div className={s.head}>
          <div>
            <div className={s.sub}>
              {wall ? (pt ? "Parede da Sala de Guerra" : "War Room wall") : pt ? "Palácio da Mente" : "Mind Place"} ·{" "}
              {v.byName} · {stageName(v.stage, pt)} · {Math.round(caseProgress(v) * 100)}%
              {/* (plan 172 phase 11) the nights left */}
              {v.nights && v.stage !== "won"
                ? ` · ${pt ? "noite" : "night"} ${Math.min(v.nights.of, v.nights.n + 1)}/${v.nights.of}`
                : ""}
            </div>
            <div className={s.title}>{v.title[L]}</div>
          </div>
          <div className={s.tabs}>
            {Tabs.map(([k, name]) => (
              <button
                key={k}
                type="button"
                className={`${s.tab} ${tab === k ? s.on : ""}`}
                onClick={() => setTab(k)}
                data-mind-tab={k}
              >
                {name}
              </button>
            ))}
            {(wall || (inWarRoom && wallCase?.id === v.id)) && v.by === myUid && (
              <button type="button" className={s.tab} onClick={() => send?.("case:wall", { on: false })}>
                {pt ? "Tirar da parede" : "Take it down"}
              </button>
            )}
            {!wall && inWarRoom && wallCase?.id !== v.id && v.by === myUid && (
              <button
                type="button"
                className={`${s.tab} ${s.close}`}
                onClick={() => send?.("case:wall", { on: true })}
                title={pt ? "Só na Sala de Guerra" : "In the War Room only"}
              >
                {pt ? "Pôr na parede" : "Put on the wall"}
              </button>
            )}
            <button type="button" className={`${s.tab} ${s.close}`} onClick={close}>
              Esc
            </button>
          </div>
        </div>

        {tab === "board" && (
          <MindBoard
            v={v}
            L={L}
            pt={pt}
            canAct={canAct}
            sel={sel}
            setSel={setSel}
            send={send}
            pinName={pinName}
            pinnable={pinnable}
            question={(q) => (
              <Question
                q={q}
                L={L}
                pt={pt}
                sel={sel}
                open={open && canAct}
                pinName={pinName}
                onLink={(id, on) => {
                  send?.("case:link", { q: q.id, id, on });
                  if (on) setSel(null);
                }}
                onAnswer={(option) => send?.("case:answer", { q: q.id, option })}
              />
            )}
          />
        )}

        {tab === "table" && v.table && <MindTable v={v} L={L} pt={pt} />}

        {tab === "notebook" && (
          <div className={s.body}>
            <div className={s.col} style={{ flex: 1 }}>
              <div className={s.lane}>
                {pt ? "Pistas" : "Clues"} · {found.length}
              </div>
              {found.map((c) => (
                <div key={c.id} className={s.card} data-mind-clue={c.id}>
                  <div className={s.name}>{c.name?.[L]}</div>
                  <div className={s.note}>{c.text?.[L]}</div>
                  <div className={s.row}>
                    {c.photo ? (
                      <span className={`${s.chip} ${s.ok}`}>{pt ? "fotografada" : "photographed"}</span>
                    ) : (
                      <span className={s.chip}>{pt ? "sem foto" : "no photo"}</span>
                    )}
                    {c.tool !== "eye" && (
                      <span className={`${s.chip} ${c.tool === "uv" ? s.uv : ""}`}>{toolName(c.tool, pt)}</span>
                    )}
                    {c.prop && (
                      <button
                        type="button"
                        className={s.btn}
                        data-mind-hold={c.id}
                        onClick={() => setInHand((w) => (w?.id === c.id && !w.lens ? null : { id: c.id, lens: false }))}
                      >
                        {pt ? "Na mão" : "In the hand"}
                      </button>
                    )}
                    {c.prop && c.tool === "magnifier" && (
                      <button
                        type="button"
                        className={s.btn}
                        data-mind-lens={c.id}
                        onClick={() => setInHand((w) => (w?.id === c.id && w.lens ? null : { id: c.id, lens: true }))}
                      >
                        {pt ? "Sob a lupa" : "Under the glass"}
                      </button>
                    )}
                  </div>
                  {inHand?.id === c.id && c.prop && <InHand prop={c.prop} lens={inHand.lens} />}
                </div>
              ))}
              {left > 0 && (
                <div className={`${s.card} ${s.dark}`}>
                  {pt
                    ? `${left} vista(s), ainda por examinar. O resto, se houver, é procurar: olhe em volta, de perto, com luz — e com o que cada coisa pede.`
                    : `${left} noticed, not yet worked. The rest, if there's any, is looking: about you, close, in light — and with what each thing wants.`}
                </div>
              )}
            </div>
            <div className={s.col} style={{ flex: 1 }}>
              <div className={s.lane}>{pt ? "Pessoas" : "People"}</div>
              {/* (plan 172 phase 4) the canvass: nobody's listed till they're asked — where it's worth asking */}
              {v.stage === "open" && (v.canvass?.length || v.asked?.length) ? (
                <div className={s.note} data-mind-canvass>
                  {v.canvass?.length
                    ? `${pt ? "Vale perguntar por aí — gente de: " : "Worth asking about — people of: "}${v.canvass
                        .map((c) => c[L])
                        .join(" · ")}. `
                    : pt
                      ? "Ninguém mais por perguntar. "
                      : "Nobody left to ask. "}
                  {v.asked?.length ? (pt ? `${v.asked.length} não viram nada.` : `${v.asked.length} saw nothing.`) : ""}
                </div>
              ) : null}
              {v.people.map((p) => (
                <div key={p.npc} className={s.card} data-mind-person={p.npc}>
                  <div className={s.name}>
                    {p.name}{" "}
                    <span className={s.chip}>
                      {p.role === "client"
                        ? pt
                          ? "cliente"
                          : "client"
                        : p.role === "bystander"
                          ? pt
                            ? "não viu nada"
                            : "saw nothing"
                          : pt
                            ? "testemunha"
                            : "witness"}
                    </span>
                  </div>
                  {p.at?.usual && (
                    <div className={s.note} style={{ fontSize: 12 }}>
                      {p.at.usual[L]}{" "}
                      <button
                        type="button"
                        className={s.btn}
                        style={{ padding: "3px 7px" }}
                        onClick={() =>
                          p.at &&
                          document.dispatchEvent(
                            new CustomEvent("case:way", { detail: { x: p.at.x, y: p.at.y, name: p.name } }),
                          )
                        }
                        data-mind-way={p.npc}
                      >
                        {pt ? "Encontrar" : "Find"}
                      </button>
                    </div>
                  )}
                  {p.says.map((q) => (
                    <div key={q.id} style={{ marginTop: 8 }} data-mind-says={q.id}>
                      <div style={{ opacity: 0.7 }}>{q.q[L]}</div>
                      {q.a ? (
                        <div>“{q.a[L]}”</div>
                      ) : (
                        <div className={s.row} style={{ marginTop: 2 }}>
                          <button
                            type="button"
                            className={s.btn}
                            onClick={() => send?.("case:ask", { id: q.id })}
                            disabled={!canAct || !open}
                            title={pt ? "Ao lado da pessoa" : "Beside them"}
                          >
                            {pt ? "Perguntar" : "Ask"}
                          </button>
                          <span style={{ fontSize: 11, opacity: 0.65 }}>
                            {pt ? "(ao lado da pessoa, ou E)" : "(beside them, or E)"}
                          </span>
                        </div>
                      )}
                      {q.a && q.judged && (
                        <div className={s.row} style={{ marginTop: 4 }}>
                          {/* (plan 172 phase 4) a verdict is a mark, not a result — till it's over */}
                          <span
                            className={`${s.chip} ${q.judged.right === undefined ? "" : q.judged.right ? s.ok : s.bad}`}
                          >
                            {verdictName(q.judged.v, pt)}
                            {q.judged.right !== undefined &&
                              ` · ${q.judged.right ? (pt ? "certo" : "right") : pt ? "errado" : "wrong"}`}
                          </span>
                          {q.retry && (
                            <span style={{ fontSize: 11, opacity: 0.75 }}>
                              {pt ? "Pode mudar de ideia uma vez:" : "You can change your mind once:"}
                            </span>
                          )}
                        </div>
                      )}
                      {q.confess && (
                        <div className={s.note} style={{ fontStyle: "italic" }} data-mind-confess={q.id}>
                          “{q.confess[L]}”
                        </div>
                      )}
                      {q.a && (!q.judged || q.retry) && (
                        <div className={s.row} style={{ marginTop: 4 }}>
                          {(["truth", "doubt", "lie"] as const).map((vd) => (
                            <button
                              key={vd}
                              type="button"
                              className={`${s.btn} ${proofFor === q.id && vd === "lie" ? s.gold : ""}`}
                              disabled={!canAct || !open}
                              onClick={() => {
                                if (vd === "lie") setProofFor(proofFor === q.id ? null : q.id);
                                else send?.("case:judge", { id: q.id, v: vd });
                              }}
                              data-mind-judge={`${q.id}:${vd}`}
                            >
                              {verdictName(vd, pt)}
                            </button>
                          ))}
                        </div>
                      )}
                      {proofFor === q.id && (!q.judged || q.retry) && q.claims && (
                        <div className={s.row} style={{ marginTop: 4 }} data-mind-claims="">
                          <span style={{ fontSize: 11, opacity: 0.75 }}>
                            {pt ? "Qual parte é mentira:" : "Which part is the lie:"}
                          </span>
                          {q.claims.map((c, i) => (
                            <button
                              key={c[0]}
                              type="button"
                              className={s.string}
                              // (the one picked: lit — the strings' own look has no "on")
                              style={
                                claim === i
                                  ? { background: "#f1d48a", color: "#2a1c10", boxShadow: "0 0 0 2px #2a1c10" }
                                  : { opacity: 0.8 }
                              }
                              aria-pressed={claim === i}
                              onClick={() => setClaim(i)}
                              data-mind-claim={i}
                            >
                              {c[L]}
                            </button>
                          ))}
                        </div>
                      )}
                      {proofFor === q.id && (!q.judged || q.retry) && (
                        <div className={s.row} style={{ marginTop: 4 }}>
                          <span style={{ fontSize: 11, opacity: 0.75 }}>{pt ? "Prova:" : "Proof:"}</span>
                          {found.length === 0 && (
                            <span style={{ fontSize: 11 }}>{pt ? "nenhuma pista achada" : "no clue found yet"}</span>
                          )}
                          {found.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className={s.string}
                              onClick={() => {
                                send?.("case:judge", {
                                  id: q.id,
                                  v: "lie",
                                  proof: c.id,
                                  ...(q.claims ? { claim } : {}),
                                });
                                setProofFor(null);
                              }}
                              data-mind-proof={c.id}
                            >
                              {c.name?.[L]}
                            </button>
                          ))}
                          {/* (plan 172, what was left) or their own routine: where they usually are, till when */}
                          {p.at?.usual && (
                            <button
                              type="button"
                              className={s.string}
                              onClick={() => {
                                send?.("case:judge", {
                                  id: q.id,
                                  v: "lie",
                                  proof: `routine:${p.npc}`,
                                  ...(q.claims ? { claim } : {}),
                                });
                                setProofFor(null);
                              }}
                              data-mind-proof="routine"
                              title={p.at.usual[L]}
                            >
                              {pt ? "A rotina dela(e)" : "Their routine"}: {p.at.usual[L]}
                            </button>
                          )}
                          {/* (plan 172 phase 4) or what someone else told you */}
                          {v.people
                            .filter((o) => o.npc !== p.npc)
                            .flatMap((o) => o.says.filter((x) => x.a).map((x) => ({ o, x })))
                            .map(({ o, x }) => (
                              <button
                                key={x.id}
                                type="button"
                                className={s.string}
                                onClick={() => {
                                  send?.("case:judge", {
                                    id: q.id,
                                    v: "lie",
                                    proof: x.id,
                                    ...(q.claims ? { claim } : {}),
                                  });
                                  setProofFor(null);
                                }}
                                data-mind-proof={x.id}
                                title={x.a?.[L]}
                              >
                                {o.name}: {x.q[L]}
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "profiles" && (
          <div className={s.body}>
            <div className={s.col} style={{ flex: 1 }}>
              <div className={s.lane}>{pt ? "Envolvidos" : "Involved"}</div>
              <div className={s.card}>
                <div className={s.name}>{v.client.name}</div>
                <div className={s.note}>{pt ? "Trouxe o caso." : "Brought the case."}</div>
                <div className={s.note} style={{ fontStyle: "italic" }}>
                  “{v.brief[L]}”
                </div>
              </div>
              {v.taken.map((t) => (
                <div key={t.npc} className={s.card}>
                  <div className={s.name}>{t.name}</div>
                  <div className={s.note}>{pt ? "Sumiu." : "Gone missing."}</div>
                </div>
              ))}
              {v.people
                .filter((p) => p.role === "witness")
                .map((p) => (
                  <div key={p.npc} className={s.card}>
                    <div className={s.name}>{p.name}</div>
                    <div className={s.note}>
                      {pt ? "Testemunha" : "Witness"} · {p.says.filter(heard).length}/{p.says.length}{" "}
                      {pt ? "ouvidos" : "heard"}
                    </div>
                  </div>
                ))}
            </div>
            <div className={s.col} style={{ flex: 1 }}>
              <div className={s.lane}>{pt ? "A coisa" : "The thing"}</div>
              {v.creature.kind ? (
                <div className={s.card} data-mind-creature={v.creature.kind}>
                  <div className={s.name}>{CREATURES[v.creature.kind].name[L]}</div>
                  <div className={s.note}>{CREATURES[v.creature.kind].lore[L]}</div>
                  {v.creature.weak && (
                    <div className={s.note}>
                      <b>{pt ? "O que fere: " : "What hurts it: "}</b>
                      {WEAKNESS_NAME[v.creature.weak][L]}. {HURT_BY[v.creature.weak][L]}
                    </div>
                  )}
                  {v.creature.lair && (
                    <div className={s.note}>
                      <b>{pt ? "Onde: " : "Where: "}</b>
                      {v.creature.lair.name[L]}
                    </div>
                  )}
                </div>
              ) : (
                <div className={`${s.card} ${s.dark}`}>
                  {pt
                    ? "Alguma coisa. Ninguém viu direito. O que a cidade conta — compare com as pistas e responda “O que os levou?” no quadro."
                    : "Something. Nobody's seen it clearly. What the town tells — weigh it against the clues, then answer “What took them?” on the board."}
                </div>
              )}
              {/* (plan 172 phase 2) the matrix: what each leaves — a row filled once its file's been read at the
                  agency's shelf; what I've found ticked along the top */}
              <div className={s.card} data-mind-matrix="">
                <div className={s.lane} style={{ marginTop: 0 }}>
                  {pt ? "O que cada uma deixa" : "What each leaves"}
                </div>
                <table style={{ width: "100%", fontSize: 11, borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th />
                      {EVIDENCE.map((e) => {
                        const have = v.clues.some((c) => c.found && c.ev === e);
                        return (
                          <th
                            key={e}
                            style={{ fontWeight: have ? 700 : 400, opacity: have ? 1 : 0.55, padding: "2px 3px" }}
                            data-mind-ev={`${e}:${have ? 1 : 0}`}
                          >
                            {EV_NAME[e][L]}
                            {have ? " ✓" : ""}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {CREATURE_KINDS.map((k) => {
                      const known = v.profiles.includes(k);
                      return (
                        <tr key={k} data-mind-profile={`${k}:${known ? 1 : 0}`}>
                          <td style={{ padding: "3px 4px 3px 0", whiteSpace: "nowrap" }}>
                            {CREATURES[k].name[L]}
                            {!known && canAct && (
                              <button
                                type="button"
                                className={s.string}
                                style={{ marginLeft: 6 }}
                                onClick={() => send?.("case:shelf", { kind: k })}
                                data-mind-shelf={k}
                              >
                                {pt ? "ler a ficha" : "read its file"}
                              </button>
                            )}
                          </td>
                          {EVIDENCE.map((e) => (
                            <td key={e} style={{ textAlign: "center" }}>
                              {known ? (EV_OF[k].includes(e) ? "●" : "") : "?"}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className={s.note} style={{ fontSize: 11 }}>
                  {pt
                    ? "Duas marcas verdadeiras nomeiam uma só. Se as que você achou não cabem em nenhuma, uma delas é falsa — ache a causa. As fichas ficam na estante da agência, no QG."
                    : "Two true kinds name one. If what you've found fits none, one of them is false — find its cause. The files are on the agency's shelf, at the HQ."}
                </div>
                {v.profiles.map((k) => (
                  <div key={k} className={s.note} data-mind-lore={k}>
                    <b>{CREATURES[k].name[L]}.</b> {CREATURES[k].lore[L]}{" "}
                    <i>
                      {pt ? "Cede a: " : "Yields to: "}
                      {WEAKS_OF[k].map((w) => WEAKNESS_NAME[w][L]).join(pt ? " ou " : " or ")}.
                    </i>
                  </div>
                ))}
              </div>
              <div className={`${s.card} ${s.dark}`} data-mind-weak="">
                <div className={s.lane} style={{ marginTop: 0, color: "#f1e7cf" }}>
                  {pt ? "O que pode feri-lo" : "What might hurt it"}
                </div>
                {WEAKNESSES.map((wk) => {
                  const known = v.creature.weak;
                  const off = known ? known !== wk : ruled.has(wk);
                  return (
                    <label
                      key={wk}
                      className={`${s.row} ${off ? s.struck : ""}`}
                      style={{ marginTop: 4, cursor: "pointer" }}
                    >
                      <input
                        type="checkbox"
                        checked={known ? known === wk : !ruled.has(wk)}
                        disabled={!!known}
                        onChange={() =>
                          setRuled((was) => {
                            const n = new Set(was);
                            if (n.has(wk)) n.delete(wk);
                            else n.add(wk);
                            return n;
                          })
                        }
                      />
                      {WEAKNESS_NAME[wk][L]}
                    </label>
                  );
                })}
                {!v.creature.weak && (
                  <div className={s.note} style={{ fontSize: 11 }}>
                    {pt ? "Risque o que as pistas descartam." : "Strike out what the clues rule out."}
                  </div>
                )}
              </div>
              {v.rhyme && (
                <div className={s.card} data-mind-rhyme="">
                  <div className={s.lane} style={{ marginTop: 0 }}>
                    {pt ? "A cantiga" : "The rhyme"}
                  </div>
                  <div className={s.note} style={{ fontStyle: "italic", whiteSpace: "pre-line" }}>
                    {v.rhyme[L].replace(" / ", "\n")}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "write" && v.truth && (
          <div className={s.body} style={{ justifyContent: "center" }}>
            <div className={s.col} style={{ width: 680 }}>
              <div className={s.card} data-mind-write="">
                <div className={s.lane} style={{ marginTop: 0 }}>
                  {pt ? "Relatório" : "Write-up"} · {v.byName}
                </div>
                <div className={s.row} style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                  {v.grade && (
                    <div
                      className={s.grade}
                      style={{ color: GRADE_TINT[v.grade.letter] }}
                      data-mind-grade={v.grade.letter}
                    >
                      {v.grade.letter}
                    </div>
                  )}
                  <div>
                    <div className={s.name} style={{ fontSize: 24 }}>
                      {v.title[L]}
                    </div>
                    <div className={s.note} style={{ fontSize: 15 }}>
                      {v.truth[L]}
                    </div>
                  </div>
                </div>
                {v.grade && (
                  <div style={{ marginTop: 10 }} data-mind-breakdown="">
                    {v.grade.parts
                      .filter((q) => q.n > 0 || q.pts !== 0)
                      .map((q) => (
                        <div key={q.id} className={s.row} style={{ marginTop: 3, justifyContent: "space-between" }}>
                          <span>
                            {GRADE_PART_NAME[q.id][L]}
                            {q.n > 1 ? ` ×${q.n}` : ""}
                          </span>
                          <span className={`${s.chip} ${q.pts < 0 ? s.bad : q.pts > 0 ? s.ok : ""}`}>
                            {q.pts > 0 ? `+${q.pts}` : q.pts}
                          </span>
                        </div>
                      ))}
                    <div className={s.row} style={{ marginTop: 6, justifyContent: "space-between" }}>
                      <b>{pt ? "Nota" : "Score"}</b>
                      <b>{v.grade.score}/100</b>
                    </div>
                  </div>
                )}
                {/* (plan 172 phase 13) the theory against what was true, line by line; what was missed; the plant */}
                <div style={{ marginTop: 10 }} data-mind-lines="">
                  {v.questions.map((q) => {
                    const said = q.options.find((o) => o.id === q.answered)?.name[L] ?? "—";
                    const was = q.options.find((o) => o.id === q.truth)?.name[L] ?? "—";
                    const ok = q.answered === q.truth;
                    return (
                      <div key={q.id} className={s.row} style={{ marginTop: 3, justifyContent: "space-between" }}>
                        <span>
                          {q.q[L]} <b>{said}</b>
                        </span>
                        <span className={`${s.chip} ${ok ? s.ok : s.bad}`}>
                          {ok ? (pt ? "era isso" : "so it was") : `${pt ? "era" : "it was"}: ${was}`}
                        </span>
                      </div>
                    );
                  })}
                  {v.plant && (
                    <div className={s.note} data-mind-plant="">
                      {pt ? "O vestígio falso: " : "The false trace: "}
                      <b>{v.plant[L]}</b> —{" "}
                      {v.called
                        ? pt
                          ? "você viu o que era."
                          : "you saw it for what it was."
                        : pt
                          ? "não foi explicado no quadro."
                          : "never explained on the board."}
                    </div>
                  )}
                  {v.missed && v.missed.length > 0 && (
                    <div className={s.note} data-mind-missed="">
                      {pt ? "Não achado: " : "Not found: "}
                      {v.missed.map((m) => m[L]).join(" · ")}
                    </div>
                  )}
                  {v.nights && (
                    <div className={s.note}>
                      {pt
                        ? `Fechado na noite ${v.nights.n + 1} de ${v.nights.of}.`
                        : `Closed on night ${v.nights.n + 1} of ${v.nights.of}.`}
                      {v.shot ? (pt ? " A coisa foi fotografada." : " The thing was photographed.") : ""}
                    </div>
                  )}
                </div>
                <div className={s.row}>
                  <span className={`${s.chip} ${s.ok}`}>{fmtMoney(v.paid ?? v.pay)}</span>
                  <span className={s.chip}>
                    {found.length}/{v.cluesAll ?? v.clues.length} {pt ? "pistas" : "clues"}
                  </span>
                  {v.taken.length > 0 && (
                    <span className={`${s.chip} ${v.freed ? s.ok : s.bad}`}>
                      {v.freed
                        ? pt
                          ? `${v.taken.map((t) => t.name).join(", ")} em casa`
                          : `${v.taken.map((t) => t.name).join(", ")} home`
                        : pt
                          ? "Ainda na toca: liberte para a parte do resgate"
                          : "Still at the lair: free them for the rescue share"}
                    </span>
                  )}
                </div>
                {v.stage === "won" && canAct && (
                  <div className={s.row}>
                    <button
                      type="button"
                      className={`${s.btn} ${s.gold}`}
                      onClick={() => {
                        send?.("case:read", {});
                        close();
                      }}
                      data-mind-file=""
                    >
                      {pt ? "Arquivar" : "File it"}
                    </button>
                    {!v.freed && v.taken.length > 0 && (
                      <span style={{ fontSize: 11, opacity: 0.7 }}>
                        {pt
                          ? "(arquivar antes de libertar deixa o resgate)"
                          : "(filing before freeing them leaves the rescue)"}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* (plan 172 phase 5) the board closes on a theory, unmarked: taking it back is mine to ask, and it's written up */}
        {tab === "board" && canAct && v.stage !== "won" && v.questions.some((q) => q.answered) && (
          <div className={s.row} style={{ padding: "0 14px 6px" }} data-mind-theory="">
            <span style={{ fontSize: 11, opacity: 0.75, flex: 1 }}>
              {pt
                ? "É a sua teoria — ninguém a corrige. Se o lugar estiver vazio ou a coisa não ceder, reabra o quadro (conta no relatório)."
                : "It's your theory — nobody marks it. If the place is empty or the thing won't yield, reopen the board (it goes on the write-up)."}
            </span>
            <button type="button" className={s.btn} onClick={() => send?.("case:reopen", {})} data-mind-reopen="">
              {pt ? "Reabrir o quadro" : "Reopen the board"}
            </button>
          </div>
        )}
        <div className={s.foot}>
          {!canAct
            ? pt
              ? "Você tem seu próprio caso: este você só olha."
              : "You've a case of your own: this one you only look at."
            : tab === "board"
              ? pt
                ? "Arraste o que achou ao quadro, depois até a pergunta que sustenta; responda. Ligar o que não sustenta conta no relatório. 1–4 abas · J ou Esc fecha"
                : "Drag what you've found onto the cork, then onto the question it supports; answer. Links that don't support it count on the write-up. 1–4 tabs · J or Esc to close"
              : pt
                ? "Uma mentira precisa de prova: uma pista achada. 1–4 abas · J ou Esc fecha"
                : "A lie needs proof: a clue you've found. 1–4 tabs · J or Esc to close"}
        </div>
      </div>
    </div>
  );
}

function Question({
  q,
  L,
  pt,
  sel,
  open,
  pinName,
  onLink,
  onAnswer,
}: {
  q: CaseView["questions"][number];
  L: 0 | 1;
  pt: boolean;
  sel: string | null;
  open: boolean;
  pinName: (id: string) => string;
  onLink: (id: string, on: boolean) => void;
  onAnswer: (option: string) => void;
}) {
  const done = q.answered;
  return (
    <div className={`${s.card} ${done ? "" : s.dark}`} data-mind-q={q.id} data-mind-answered={done ?? ""}>
      <div className={s.row} style={{ marginTop: 0 }}>
        <div className={s.name} style={{ flex: 1 }}>
          {q.q[L]}
        </div>
        {sel && !done && !q.links.includes(sel) && (
          <button
            type="button"
            className={s.string}
            onClick={() => onLink(sel, true)}
            disabled={!open}
            data-mind-link={q.id}
          >
            {pt ? "Ligar aqui" : "Link here"}
          </button>
        )}
      </div>
      {q.links.length > 0 && (
        <div className={s.row}>
          {q.links.map((id) => (
            <button
              key={id}
              type="button"
              className={s.string}
              style={{ background: "rgba(184,50,42,.75)" }}
              onClick={() => !done && onLink(id, false)}
              title={done ? "" : pt ? "Desligar" : "Unlink"}
            >
              {pinName(id).slice(0, 42)}
              {!done && " ×"}
            </button>
          ))}
        </div>
      )}
      <div className={s.row}>
        {q.options.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`${s.btn} ${done === o.id ? s.gold : ""}`}
            style={done ? undefined : { color: "#f1e7cf", borderColor: "rgba(241,231,207,.3)" }}
            disabled={!!done || !open}
            onClick={() => onAnswer(o.id)}
            data-mind-option={`${q.id}:${o.id}`}
          >
            {o.name[L]}
            {o.dir && <span style={{ display: "block", fontSize: 10, opacity: 0.7, marginTop: 2 }}>{o.dir[L]}</span>}
          </button>
        ))}
      </div>
      {!done && !!q.lost && (
        <div className={s.note} style={{ fontSize: 11 }} data-mind-lost={q.id}>
          {pt
            ? "Uma prova ficou perdida (um depoimento mal julgado): responda com o que tem."
            : "A piece of proof is lost (a misjudged statement): answer with what you have."}
        </div>
      )}
    </div>
  );
}

const toolName = (t: string, pt: boolean) =>
  t === "magnifier"
    ? pt
      ? "lupa"
      : "magnifier"
    : t === "printkit"
      ? pt
        ? "digitais"
        : "print kit"
      : t === "uv"
        ? "UV"
        : t;
const verdictName = (v: Verdict, pt: boolean) =>
  v === "truth" ? (pt ? "Verdade" : "Truth") : v === "doubt" ? (pt ? "Dúvida" : "Doubt") : pt ? "Mentira" : "Lie";
