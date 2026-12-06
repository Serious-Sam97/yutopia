"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useRef, useState } from "react";
import { lang } from "@/lib/i18n";
import { caseProgress, GRADE_TINT, stageName } from "@/world/case-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../ctx";

// (plan 149) The detective's work on the lamp HUD: my case's card top left (its title, its stage, how far along — the
// errand's look; J the Mind Place, U the UV), a client's offer in the top middle (who, the case, E by them or the
// buttons — the phone's Jobs app answers it too — and its clock), a clue just found (L.A. Noire's: its name, what it
// says, a photo for evidence), the case won (the pay, the truth), and the UV's chip while it's on.
// (plan 155) The found card turns the clue's thing in a little window (tp/clue-peek.ts, loaded when shown); the won card
// shows the grade and says to free the taken at the lair; the case stays (its write-up in the Mind Place) till filed.

function CluePeek({ prop }: { prop: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let stop: (() => void) | null = null;
    let dead = false;
    void import("@/world/tp/clue-peek").then((m) => {
      if (!dead) stop = m.peek(cv, prop);
    });
    return () => {
      dead = true;
      stop?.();
    };
  }, [prop]);
  return (
    <canvas ref={ref} className="l-case-peek" style={{ width: 150, height: 110, float: "right", marginLeft: 10 }} />
  );
}

export function LampDetective() {
  const v = useHud((s) => s.case);
  const offer = useHud((s) => s.caseOffer);
  const found = useHud((s) => s.caseFound);
  const won = useHud((s) => s.caseWon);
  const uv = useHud((s) => s.caseUv);
  const dust = useHud((s) => s.caseDust);
  const hold = useHud((s) => s.caseHold);
  const errand = useHud((s) => !!s.transport?.run);
  const order = useHud((s) => !!s.crime?.order);
  const contract = useHud((s) => !!s.builder?.contract);
  const w = useWorld();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!offer) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [offer]);
  const pt = lang() === "pt";
  const L = pt ? 1 : 0;
  const top = 30 + (errand ? 220 : 0) + (order ? 220 : 0) + (contract ? 220 : 0);
  const left = offer ? Math.max(0, offer.until - Date.now()) : 0;
  const answer = (accept: boolean) => w?.send("case:offer", { accept });
  const [asked, setAsked] = useState<number[]>([]);
  const offerId = offer?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new offer, nothing asked yet
  useEffect(() => setAsked([]), [offerId]);
  const found1 = found && v ? v.clues.find((c) => c.id === found.clue) : undefined;
  return (
    <>
      {v && (
        <div
          className="absolute l-glow l-errand l-case"
          style={{ left: 36, top, width: 340 }}
          data-lamp-case={v.id}
          data-case-stage={v.stage}
        >
          <div className="l-cap">
            {pt ? "Caso" : "Case"} · {v.client.name}
          </div>
          <div className="l-errand-line">{v.title[L]}</div>
          <div className="l-errand-what">
            {v.stage === "found" && v.creature.lair
              ? `${stageName(v.stage, pt)} · ${v.creature.lair.name[L]}`
              : stageName(v.stage, pt)}
          </div>
          <div className="l-errand-row" style={{ fontSize: 15, fontFamily: "var(--f-sans)" }}>
            <span className="l-errand-bar" style={{ width: 150 }}>
              <i style={{ width: `${Math.round(caseProgress(v) * 100)}%`, background: "#f3d27a" }} />
            </span>
            <span>
              <span className="l-key sm">J</span> {pt ? "Palácio da Mente" : "Mind Place"}
            </span>
            <span>
              <span className="l-key sm">U</span> UV
            </span>
          </div>
        </div>
      )}
      {offer && left > 0 && (
        <div className="absolute l-case-offer pointer-events-auto" data-case-offer={offer.id}>
          <div className="l-cap">
            {offer.client.npc === "vortex"
              ? "vortex · *kkzzt*"
              : `${pt ? "Um cliente" : "A client"} · ${offer.client.name}`}
          </div>
          <div className="l-case-title">{offer.title[L]}</div>
          <div className="l-case-brief">“{offer.brief[L]}”</div>
          {/* (plan 172 phase 12) three things to ask before it's taken */}
          {offer.asks?.map((a, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the three questions, fixed
            <div key={i} style={{ marginTop: 4, fontSize: 13 }} data-case-ask={i}>
              {asked.includes(i) ? (
                <>
                  <div style={{ opacity: 0.7 }}>{a.q[L]}</div>
                  <div>“{a.a[L]}”</div>
                </>
              ) : (
                <button
                  type="button"
                  className="l-case-btn"
                  style={{ fontSize: 13, padding: "2px 8px" }}
                  onClick={() => {
                    setAsked((was) => [...was, i]);
                    w?.send("case:offer:ask", { n: i });
                  }}
                >
                  {a.q[L]}
                </button>
              )}
            </div>
          ))}
          <div className="l-case-row">
            <button type="button" className="l-case-btn on" onClick={() => answer(true)} data-case-accept="">
              {pt ? "Aceitar" : "Take it"}
            </button>
            <button type="button" className="l-case-btn" onClick={() => answer(false)} data-case-decline="">
              {pt ? "Recusar" : "Turn it down"}
            </button>
            <span className="l-case-clock">{Math.ceil(left / 1000)}s</span>
          </div>
          <div className="l-case-hint">
            {offer.client.npc === "vortex"
              ? pt
                ? "Ou responda no app Empregos do celular (P)."
                : "Or answer it in the phone's Jobs app (P)."
              : pt
                ? `Converse com ${offer.client.name} (E), ou responda aqui ou no app Empregos (P).`
                : `Talk it through with ${offer.client.name} (E), or answer here or in the Jobs app (P).`}
          </div>
        </div>
      )}
      {found && (
        <div className="absolute l-case-found" data-case-found={found.clue}>
          {found1?.prop && <CluePeek key={found.clue} prop={found1.prop} />}
          <div className="l-cap">{pt ? "Pista" : "Clue"}</div>
          <div className="l-case-title">{found.name[L]}</div>
          <div className="l-case-note">{found.text[L]}</div>
          <div className="l-case-hint">
            {found1?.photo
              ? pt
                ? "Fotografada: é prova."
                : "Photographed: it's evidence."
              : pt
                ? "Fotografe com a câmera do celular (P) para virar prova · J para fixá-la no quadro"
                : "Photograph it with the phone's camera (P) for evidence · J to pin it on the board"}
          </div>
        </div>
      )}
      {won && (
        <div className="absolute l-case-found l-case-won" data-case-won={won.pay}>
          <div className="l-cap">{pt ? "Caso encerrado" : "Case closed"}</div>
          <div className="l-case-title">
            {won.grade && (
              <span style={{ color: GRADE_TINT[won.grade.letter], marginRight: 10 }} data-case-grade={won.grade.letter}>
                {won.grade.letter}
              </span>
            )}
            {fmtMoney(won.pay)}
          </div>
          <div className="l-case-note">{won.truth[L]}</div>
          {(won.held?.length ?? 0) > 0 && (
            <div className="l-case-hint">
              {pt
                ? `${(won.held ?? []).join(", ")} ainda ${(won.held?.length ?? 0) > 1 ? "estão presos" : "está preso"} na toca — vá até lá e liberte (E): o resgate paga à parte.`
                : `${(won.held ?? []).join(", ")} still held at the lair — go and free them (E): the rescue pays on top.`}
            </div>
          )}
          <div className="l-case-hint">
            {pt ? "O relatório está no Palácio da Mente (J)." : "The write-up is in the Mind Place (J)."}
          </div>
          <button
            type="button"
            className="l-case-btn pointer-events-auto"
            style={{ marginTop: 8 }}
            onClick={() => hud.set({ caseWon: null })}
          >
            OK
          </button>
        </div>
      )}
      {/* (plan 172 phase 9, the rest) the moth's dust: the picture gone pale, clearing; the Drowned's hold */}
      {dust > Date.now() && (
        <div
          key={dust}
          className="absolute inset-0 pointer-events-none"
          data-case-dust=""
          style={{
            background: "radial-gradient(circle, rgba(226,214,170,0.82) 0%, rgba(200,186,140,0.97) 70%)",
            animation: `l-case-dust ${Math.max(200, dust - Date.now())}ms ease-in forwards`,
          }}
        >
          <style>{"@keyframes l-case-dust{0%{opacity:1}60%{opacity:.9}100%{opacity:0}}"}</style>
        </div>
      )}
      {hold && (
        <>
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(10,40,60,0.25) 0%, rgba(4,18,30,0.85) 80%)" }}
          />
          <div
            className="absolute l-glow l-case-found"
            style={{ left: "50%", top: "62%", transform: "translateX(-50%)", textAlign: "center" }}
            data-case-hold={hold.n}
          >
            <div className="l-case-title">{pt ? "Ela te segura debaixo d'água" : "It's holding you under"}</div>
            <div className="l-case-hint">
              <span className="l-key sm">Space</span> {pt ? "bata sem parar para se soltar" : "mash to kick free"} ·{" "}
              {Math.min(hold.n, hold.need)}/{hold.need}
            </div>
          </div>
        </>
      )}
      {uv && (
        <div className="absolute l-case-uv" data-case-uv="">
          UV <span className="l-key sm">U</span>
        </div>
      )}
    </>
  );
}
