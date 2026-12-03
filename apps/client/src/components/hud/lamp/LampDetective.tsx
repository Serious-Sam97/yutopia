"use client";

import { fmtMoney } from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { caseProgress, stageName } from "@/world/case-math";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../ctx";

// (plan 149) The detective's work on the lamp HUD: my case's card top left (its title, its stage, how far along — the
// errand's look; J the Mind Place, U the UV), a client's offer in the top middle (who, the case, E by them or the
// buttons — the phone's Jobs app answers it too — and its clock), a clue just found (L.A. Noire's: its name, what it
// says, a photo for evidence), the case won (the pay, the truth), and the UV's chip while it's on.

export function LampDetective() {
  const v = useHud((s) => s.case);
  const offer = useHud((s) => s.caseOffer);
  const found = useHud((s) => s.caseFound);
  const won = useHud((s) => s.caseWon);
  const uv = useHud((s) => s.caseUv);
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
                ? `Fale com ${offer.client.name} (E), ou responda no app Empregos (P).`
                : `Talk to ${offer.client.name} (E), or answer it in the Jobs app (P).`}
          </div>
        </div>
      )}
      {found && (
        <div className="absolute l-case-found" data-case-found={found.clue}>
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
          <div className="l-case-title">{fmtMoney(won.pay)}</div>
          <div className="l-case-note">{won.truth[L]}</div>
          {won.saved.length > 0 && (
            <div className="l-case-hint">
              {won.saved.join(", ")} {pt ? "de volta, abalado(s) — mas vivo(s)." : "back, shaken — but alive."}
            </div>
          )}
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
      {uv && (
        <div className="absolute l-case-uv" data-case-uv="">
          UV <span className="l-key sm">U</span>
        </div>
      )}
    </>
  );
}
