"use client";

import { isJob, type JobId } from "@yutopia/shared/jobs";
import { useEffect, useMemo } from "react";
import { useLang } from "@/lib/i18n";
import { offerOf } from "@/world/job-offer";
import { jobPlaceNear } from "@/world/jobs-near";
import { hud, useHud } from "@/world/store";
import { useWorld } from "./ctx";
import s from "./job-offer.module.css";

// (docs/plan/156-depots-and-job-offer.md, phase B — F3a, F4a) The job's offer, at its place before the hire: asked for
// work at the desk ("Pedir emprego"), this opens instead of hiring on the spot — what the job is and where it hires, its
// five ranks (the XP each starts at, what each opens, the pay over the first), my rank if I've held it (kept), the rules;
// Hire sends jobs:hire (the server checks it all again), Not now / Esc / walking off closes it. The rows are
// world/job-offer.ts's. The pointer's let go while it's open (any panel: ctl/focus.ts pointerWanted). Look F (plan 125).

const WORDS: Record<string, [string, string]> = {
  offer: ["Job offer", "Vaga de emprego"],
  at: ["At the {place}", "Em: {place}"],
  ranks: ["Ranks", "Níveis"],
  rules: ["The rules", "As regras"],
  yours: ["Your rank", "Seu nível"],
  kept: ["Kept from before — you pick up where you left off.", "Guardado de antes — você continua de onde parou."],
  rankOf: ["{n} of 5", "{n} de 5"],
  top: ["Top rank", "Nível máximo"],
  hire: ["Hire", "Contratar"],
  notNow: ["Not now", "Agora não"],
  colRank: ["Rank", "Nível"],
  colXp: ["XP", "XP"],
  colOpens: ["Opens", "Libera"],
  colPay: ["Pay", "Pagamento"],
};

export function JobOffer({ objectId, stay = false }: { objectId: string; stay?: boolean }) {
  const pt = useLang() === "pt";
  const w = useWorld();
  const jobs = useHud((h) => h.jobs);
  const job: JobId | null = isJob(objectId) ? objectId : null;
  const offer = useMemo(() => (job ? offerOf(job, jobs ?? [], pt) : null), [job, jobs, pt]);
  const tt = (k: string, v: Record<string, string | number> = {}) =>
    (WORDS[k]?.[pt ? 1 : 0] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ""));
  const close = () => hud.set({ panel: { kind: null } });
  const can = !!offer && !offer.blocked;
  const hire = () => {
    if (!w || !job || !can) return;
    w.send("jobs:hire", { job });
    // (plan 159 F5a: at the counter (JobDesk) it stays open — the job's page once hired)
    if (!stay) close();
  };

  // (walked off from the place — or hired some other way, the phone's: closed)
  useEffect(() => {
    if (!job) return;
    const id = setInterval(() => {
      if (!w) return;
      const off = jobPlaceNear(w.map, { level: w.level, x: w.me.x, y: w.me.y }) !== job;
      if (off || (!stay && hud.get().jobs?.some((j) => j.job === job && j.hired))) hud.set({ panel: { kind: null } });
    }, 400);
    return () => clearInterval(id);
  }, [w, job, stay]);
  // Esc: closed; Enter: hired (when it can be)
  // biome-ignore lint/correctness/useExhaustiveDependencies: read fresh each key
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Escape") close();
      else if ((e.code === "Enter" || e.code === "NumpadEnter") && !e.repeat) hire();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [can, job, w]);

  if (!offer) return null;
  const you = offer.you;
  return (
    <div
      className={`lamp ${s.dim}`}
      data-job-offer={offer.job}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <section className={s.card} role="dialog" aria-modal="true" aria-label={`${tt("offer")} · ${offer.name}`}>
        <header className={s.head}>
          <div className="l-cap">
            {tt("offer")}
            {offer.place ? ` · ${tt("at", { place: offer.place })}` : ""}
          </div>
          <h2 className={s.name}>{offer.name}</h2>
          <p className={s.blurb}>{offer.blurb}</p>
        </header>

        {you && (
          <div className={s.you} data-job-offer-rank={you.rank}>
            <div className={s.youTop}>
              <span className="l-cap">{tt("yours")}</span>
              <b>{you.title}</b>
              <span className={s.youN}>{tt("rankOf", { n: you.rank })}</span>
              <span className={s.youXp}>
                {you.next === null ? `${you.xp} XP · ${tt("top")}` : `${you.xp} / ${you.next} XP`}
              </span>
            </div>
            <div className={s.bar}>
              <i style={{ width: `${Math.round(you.progress * 100)}%` }} />
            </div>
            <div className={s.kept}>{tt("kept")}</div>
          </div>
        )}

        <div className={`l-cap ${s.sec}`}>{tt("ranks")}</div>
        <div className={s.ranks}>
          <div className={s.th}>
            <span>{tt("colRank")}</span>
            <span>{tt("colXp")}</span>
            <span>{tt("colOpens")}</span>
            <span>{tt("colPay")}</span>
          </div>
          {offer.ranks.map((r) => (
            <div
              key={r.n}
              className={`${s.rank} ${r.mine ? s.mine : ""} ${r.passed ? s.passed : ""}`}
              data-offer-rank={r.n}
            >
              <span className={s.title}>
                <b className={s.n}>{r.n}</b>
                {r.title}
              </span>
              <span className={s.xp}>{r.xp}</span>
              <span className={r.opens ? s.opens : s.only}>{r.perk}</span>
              <span className={s.pay}>{r.pay}</span>
            </div>
          ))}
        </div>

        <div className={`l-cap ${s.sec}`}>{tt("rules")}</div>
        <ul className={s.rules}>
          {offer.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>

        {offer.blocked && (
          <p className={s.blocked} data-job-offer-blocked={offer.blocked.why}>
            {offer.blocked.text}
          </p>
        )}

        <footer className={s.foot}>
          <button type="button" className={s.hire} disabled={!can} onClick={hire} data-testid="job-offer-hire">
            <span className={`l-key sm ${s.keyDark}`}>↵</span>
            {tt("hire")}
          </button>
          <button type="button" className={s.later} onClick={close} data-testid="job-offer-later">
            <span className="l-key sm">Esc</span>
            {tt("notNow")}
          </button>
        </footer>
      </section>
    </div>
  );
}
