"use client";

import { CREATURES, type CaseView, type Verdict, WEAKNESS_NAME } from "@yutopia/shared/cases";
import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { caseProgress, stageName } from "@/world/case-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "./ctx";
import s from "./mind.module.css";

// (plan 149) The Mind Place (J; AW2's): the room dimmed, my case's board in a walnut frame. Board: the pins (clues found,
// statements heard) and the four questions — a pin picked, then "link" on a question strings it there; an answer
// tried once enough's linked (the server says if not). Notebook: the clues (what each says, photographed or not) and the
// people (asked — beside them —, judged Truth/Doubt/Lie, a lie with its proof: a clue found). Profiles: who's in it,
// the creature once it's named. Write-up: the truth, once won.
// objectId "wall": the War Room's wall — whoever's case is up there, worked by any detective in the room (the server's
// caseFor: my own case first, so with one of my own I only look at someone else's); "notebook": opens on the notebook.

type Tab = "board" | "notebook" | "profiles" | "write";
type Says = CaseView["people"][number]["says"][number];

export function MindPlace({ objectId }: { objectId: string }) {
  const w = useWorld();
  const mineCase = useHud((h) => h.case);
  const wallCase = useHud((h) => h.caseWall);
  const wall = objectId === "wall";
  const v = wall ? wallCase : mineCase;
  const [tab, setTab] = useState<Tab>(objectId === "notebook" ? "notebook" : "board");
  const [sel, setSel] = useState<string | null>(null);
  const [proofFor, setProofFor] = useState<string | null>(null);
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

  return (
    <div className={s.dim} data-mind={wall ? "wall" : tab} data-mind-case={v.id}>
      <div className={s.frame}>
        <div className={s.head}>
          <div>
            <div className={s.sub}>
              {wall ? (pt ? "Parede da Sala de Guerra" : "War Room wall") : pt ? "Palácio da Mente" : "Mind Place"} ·{" "}
              {v.byName} · {stageName(v.stage, pt)} · {Math.round(caseProgress(v) * 100)}%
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
          <div className={s.body}>
            {/* the pins: what's on the board, what could be */}
            <div className={s.col} style={{ width: 330, flexShrink: 0 }}>
              <div className={s.lane}>{pt ? "No quadro" : "On the board"}</div>
              {v.pins.length === 0 && (
                <div className={`${s.card} ${s.dark}`}>
                  {pt
                    ? "Nada fixado ainda. Fixe pistas e depoimentos abaixo."
                    : "Nothing pinned yet. Pin clues and statements below."}
                </div>
              )}
              {v.pins.map((id) => (
                <div key={id} className={`${s.card} ${sel === id ? s.sel : ""}`} data-mind-pin={id}>
                  <div>{pinName(id)}</div>
                  <div className={s.row}>
                    <button
                      type="button"
                      className={`${s.btn} ${sel === id ? s.gold : ""}`}
                      onClick={() => setSel(sel === id ? null : id)}
                      disabled={!canAct}
                    >
                      {sel === id ? (pt ? "Ligando…" : "Linking…") : pt ? "Ligar" : "Link"}
                    </button>
                    <button
                      type="button"
                      className={s.btn}
                      onClick={() => {
                        if (sel === id) setSel(null);
                        send?.("case:pin", { id, on: false });
                      }}
                      disabled={!canAct}
                    >
                      {pt ? "Soltar" : "Unpin"}
                    </button>
                  </div>
                </div>
              ))}
              {pinnable.length > 0 && <div className={s.lane}>{pt ? "Para fixar" : "To pin"}</div>}
              {pinnable.map((id) => (
                <div key={id} className={`${s.card} ${s.dark}`}>
                  <div>{pinName(id)}</div>
                  <div className={s.row}>
                    <button
                      type="button"
                      className={s.btn}
                      style={{ color: "#f3d27a", borderColor: "rgba(243,210,122,.4)" }}
                      onClick={() => send?.("case:pin", { id, on: true })}
                      disabled={!canAct}
                      data-mind-pinit={id}
                    >
                      {pt ? "Fixar" : "Pin"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {/* the questions: their strings, their answers */}
            <div className={s.col} style={{ flex: 1 }}>
              {v.questions.map((q) => (
                <Question
                  key={q.id}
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
              ))}
              {v.wrong > 0 && (
                <div className={`${s.card} ${s.dark}`}>
                  {pt
                    ? `Respostas erradas: ${v.wrong} (custam no relatório)`
                    : `Wrong answers: ${v.wrong} (they cost on the write-up)`}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "notebook" && (
          <div className={s.body}>
            <div className={s.col} style={{ flex: 1 }}>
              <div className={s.lane}>
                {pt ? "Pistas" : "Clues"} · {found.length}/{v.clues.length}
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
                  </div>
                </div>
              ))}
              {left > 0 && (
                <div className={`${s.card} ${s.dark}`}>
                  {pt
                    ? `${left} ainda por achar. Perto de uma, um sino toca — mais rápido quanto mais perto.`
                    : `${left} still to find. Near one, a chime rings — quicker the nearer.`}
                </div>
              )}
            </div>
            <div className={s.col} style={{ flex: 1 }}>
              <div className={s.lane}>{pt ? "Pessoas" : "People"}</div>
              {v.people.map((p) => (
                <div key={p.npc} className={s.card} data-mind-person={p.npc}>
                  <div className={s.name}>
                    {p.name}{" "}
                    <span className={s.chip}>
                      {p.role === "client" ? (pt ? "cliente" : "client") : pt ? "testemunha" : "witness"}
                    </span>
                  </div>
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
                            title={pt ? "Ao lado dela(e)" : "Beside them"}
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
                          <span className={`${s.chip} ${q.judged.right ? s.ok : s.bad}`}>
                            {verdictName(q.judged.v, pt)} ·{" "}
                            {q.judged.right ? (pt ? "certo" : "right") : pt ? "errado" : "wrong"}
                          </span>
                        </div>
                      )}
                      {q.a && !q.judged && (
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
                      {proofFor === q.id && !q.judged && (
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
                                send?.("case:judge", { id: q.id, v: "lie", proof: c.id });
                                setProofFor(null);
                              }}
                              data-mind-proof={c.id}
                            >
                              {c.name?.[L]}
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
                      {WEAKNESS_NAME[v.creature.weak][L]}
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
                    ? "Alguma coisa. Ninguém viu direito. Responda “O que os levou?” no quadro."
                    : "Something. Nobody's seen it clearly. Answer “What took them?” on the board."}
                </div>
              )}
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
            <div className={s.col} style={{ width: 640 }}>
              <div className={s.card} data-mind-write="">
                <div className={s.lane} style={{ marginTop: 0 }}>
                  {pt ? "Relatório" : "Write-up"} · {v.byName}
                </div>
                <div className={s.name} style={{ fontSize: 24, marginTop: 6 }}>
                  {v.title[L]}
                </div>
                <div className={s.note} style={{ fontSize: 15 }}>
                  {v.truth[L]}
                </div>
                <div className={s.row}>
                  <span className={`${s.chip} ${s.ok}`}>{fmtMoney(v.pay)}</span>
                  <span className={s.chip}>
                    {found.length}/{v.clues.length} {pt ? "pistas" : "clues"}
                  </span>
                  {v.wrong > 0 && (
                    <span className={`${s.chip} ${s.bad}`}>
                      {v.wrong} {pt ? "erradas" : "wrong"}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className={s.foot}>
          {!canAct
            ? pt
              ? "Você tem seu próprio caso: este você só olha."
              : "You've a case of your own: this one you only look at."
            : tab === "board"
              ? pt
                ? "Fixe o que achou, ligue aos itens certos, responda. 1 Quadro · 2 Caderno · 3 Perfis · J ou Esc fecha"
                : "Pin what you've found, link it to the right question, answer. 1 Board · 2 Notebook · 3 Profiles · J or Esc to close"
              : pt
                ? "Uma mentira precisa de prova: uma pista achada. 1 Quadro · 2 Caderno · 3 Perfis · J ou Esc fecha"
                : "A lie needs proof: a clue you've found. 1 Board · 2 Notebook · 3 Profiles · J or Esc to close"}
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
          </button>
        ))}
      </div>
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
