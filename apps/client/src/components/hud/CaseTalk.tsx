"use client";

// (plan 172, what was left) The offer as a talk: E at the client who's come with a case opens it — what they say,
// the three things to ask (each answered in their words, aloud too), then taken or turned down. The corner's card
// and the phone's still answer it; this is the same offer, face to face.
import { useEffect, useState } from "react";
import { lang } from "@/lib/i18n";
import { hud, useHud } from "@/world/store";
import { useWorld } from "./ctx";
import s from "./mind.module.css";

export function CaseTalk(_: { objectId: string }) {
  const w = useWorld();
  const offer = useHud((h) => h.caseOffer);
  const pt = lang() === "pt";
  const L = pt ? 1 : 0;
  const [asked, setAsked] = useState<number[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const close = () => hud.set({ panel: { kind: null } });
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 500);
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        hud.set({ panel: { kind: null } });
      }
    };
    window.addEventListener("keydown", k);
    return () => {
      clearInterval(iv);
      window.removeEventListener("keydown", k);
    };
  }, []);
  const left = offer ? offer.until - now : 0;
  // (gone: taken elsewhere, or its time ran out)
  useEffect(() => {
    if (!offer || left <= 0) hud.set({ panel: { kind: null } });
  }, [offer, left]);
  if (!offer || left <= 0) return null;
  const vortex = offer.client.npc === "vortex";
  const name = vortex ? "vortex" : offer.client.name;
  const line = (who: string, text: string, mine = false) => (
    <div style={{ margin: "6px 0", textAlign: mine ? "right" : "left" }}>
      <div style={{ fontSize: 11, opacity: 0.6 }}>{who}</div>
      <div style={{ fontSize: 15, fontStyle: mine ? "normal" : "italic" }}>{mine ? text : `“${text}”`}</div>
    </div>
  );
  const answer = (accept: boolean) => {
    w?.send("case:offer", { accept });
    close();
  };
  return (
    <div className={s.dim} data-case-talk={offer.id}>
      <div className={s.frame} style={{ background: "rgba(24,18,12,.96)", maxWidth: 560 }}>
        <div className={s.head}>
          <div>
            <div className={s.sub}>{pt ? "Um cliente" : "A client"}</div>
            <div style={{ fontSize: 20 }}>{name}</div>
          </div>
          <div className={s.sub}>{Math.ceil(left / 1000)}s</div>
        </div>
        <div className={`${s.card} ${s.dark}`} style={{ maxHeight: "46vh", overflowY: "auto" }}>
          <div style={{ fontSize: 13, opacity: 0.75 }}>{offer.title[L]}</div>
          {line(name, offer.brief[L])}
          {asked.map((i) => {
            const a = offer.asks?.[i];
            return a ? (
              <div key={i} data-case-talk-said={i}>
                {line(pt ? "Você" : "You", a.q[L], true)}
                {line(name, a.a[L])}
              </div>
            ) : null;
          })}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
          {offer.asks?.map((a, i) =>
            asked.includes(i) ? null : (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: the three questions, fixed
                key={i}
                type="button"
                className={s.btn}
                style={{ textAlign: "left" }}
                onClick={() => {
                  setAsked((was) => [...was, i]);
                  w?.send("case:offer:ask", { n: i });
                }}
                data-case-talk-ask={i}
              >
                {a.q[L]}
              </button>
            ),
          )}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12, justifyContent: "flex-end" }}>
          <button type="button" className={s.btn} onClick={close}>
            {pt ? "Deixe-me pensar" : "Let me think"}
          </button>
          <button type="button" className={s.btn} onClick={() => answer(false)} data-case-talk-decline="">
            {pt ? "Não posso pegar" : "I can't take it"}
          </button>
          <button type="button" className={`${s.btn} ${s.gold}`} onClick={() => answer(true)} data-case-talk-accept="">
            {pt ? "Eu pego o caso" : "I'll take the case"}
          </button>
        </div>
      </div>
    </div>
  );
}
