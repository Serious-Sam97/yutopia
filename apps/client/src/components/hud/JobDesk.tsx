"use client";

import { fmtMoney, isJob, JOBS, type JobId, RANK_PAY, RANK_XP, rankOf, rankProgress } from "@yutopia/shared/jobs";
import { useEffect, useState } from "react";
import { yutopia } from "@/lib/api";
import { useLang, useTr } from "@/lib/i18n";
import { jobPlaceNear } from "@/world/jobs-near";
import { hud, useHud } from "@/world/store";
import { useWorld } from "./ctx";
import { JobOffer } from "./JobOffer";
import s from "./job-offer.module.css";
import ps from "./phone/phone.module.css";
import { BuilderBoard } from "./phone/screens/builder";
import { CrimeBurner } from "./phone/screens/crime";
import { DetectiveBoard } from "./phone/screens/detective";
import { PoliceBoard } from "./phone/screens/police";
import { TransportBoard } from "./phone/screens/transport";

// (docs/plan/159-jobs-feedback.md, F5a) The job's counter: talked to at its desk ("Empregos · …"), a modal in the
// HUD's look F instead of the phone. Not hired there: plan 156's offer is its page (Hire, and it turns into this). Hired:
// two pages — my job (rank and XP, what the next rank brings, pay today and in all, on or off duty, quit) and its board
// (the job's own: transport's loads, the police's MDT, the builders' contracts, the detective's case, the burner) —
// the phone's own parts, the same. Esc / Close / walking off closes it. The phone keeps its Jobs app for when I'm away.

const WORDS: Record<string, [string, string]> = {
  desk: ["The counter", "Balcão"],
  at: ["At the {place}", "Em: {place}"],
  mine: ["My job", "Meu emprego"],
  board: ["The board", "Quadro"],
  close: ["Close", "Fechar"],
  pay: ["Pay", "Pagamento"],
  none: ["Nothing paid yet.", "Nada pago ainda."],
  duty: ["Duty", "Serviço"],
};

const BOARDS: Record<JobId, () => React.ReactNode> = {
  transport: () => <TransportBoard />,
  police: () => <PoliceBoard />,
  criminal: () => <CrimeBurner />,
  builder: () => <BuilderBoard />,
  detective: () => <DetectiveBoard />,
};

export function JobDesk({ objectId }: { objectId: string }) {
  const job: JobId | null = isJob(objectId) ? objectId : null;
  const hired = useHud((h) => !!job && !!h.jobs?.some((j) => j.job === job && j.hired));
  if (!job) return null;
  // (not hired: the offer — Hire turns it into the counter's job page, staying open)
  if (!hired) return <JobOffer objectId={job} stay />;
  return <Desk job={job} />;
}

function Desk({ job }: { job: JobId }) {
  const pt = useLang() === "pt";
  const L = pt ? 1 : 0;
  const t = useTr();
  const w = useWorld();
  const mine = useHud((h) => h.jobs?.find((j) => j.job === job && j.hired) ?? null);
  const [page, setPage] = useState<"job" | "board">("job");
  const [quitting, setQuitting] = useState(false);
  const [paid, setPaid] = useState<{ today: number; total: number } | null>(null);
  const seq = useHud((h) => h.money?.seq ?? 0);
  const tt = (k: string, v: Record<string, string | number> = {}) =>
    (WORDS[k]?.[L] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ""));
  const close = () => hud.set({ panel: { kind: null } });

  // (pay read again as money moves — the statement's)
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again after each move
  useEffect(() => {
    let live = true;
    yutopia
      .myMoney()
      .then((r) => live && setPaid(r.pay?.[job] ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [seq, job]);
  // (walked off from the counter: closed)
  useEffect(() => {
    const id = setInterval(() => {
      if (!w) return;
      if (jobPlaceNear(w.map, { level: w.level, x: w.me.x, y: w.me.y }) !== job) hud.set({ panel: { kind: null } });
    }, 400);
    return () => clearInterval(id);
  }, [w, job]);
  // Esc: closed; Tab: the other page
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Escape") hud.set({ panel: { kind: null } });
      else if (e.code === "Tab" && !e.repeat) setPage((p) => (p === "job" ? "board" : "job"));
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, []);

  if (!w || !mine) return null;
  const d = JOBS[job];
  const xp = mine.xp;
  const rank = rankOf(xp);
  const top = rank >= RANK_XP.length;
  const perk = top ? null : d.perks[rank]?.[L];
  const Board = BOARDS[job];
  return (
    <div className={`lamp ${s.dim}`} data-job-desk={job} onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <section className={s.card} role="dialog" aria-modal="true" aria-label={`${tt("desk")} · ${d.name[L]}`}>
        <header className={s.head}>
          <div className="l-cap">
            {tt("desk")}
            {d.place ? ` · ${tt("at", { place: d.place.name[L] })}` : ""}
          </div>
          <h2 className={s.name}>{d.name[L]}</h2>
          <div className={s.tabs}>
            <button
              type="button"
              className={page === "job" ? s.tabOn : s.tab}
              onClick={() => setPage("job")}
              data-desk-page="job"
            >
              {tt("mine")}
            </button>
            <button
              type="button"
              className={page === "board" ? s.tabOn : s.tab}
              onClick={() => setPage("board")}
              data-desk-page="board"
            >
              {tt("board")}
            </button>
            <span className={`l-key sm ${s.tabKey}`}>Tab</span>
          </div>
        </header>

        {page === "job" ? (
          <>
            <div className={s.you} data-desk-rank={rank}>
              <div className={s.youTop}>
                <b>{d.ranks[rank - 1][L]}</b>
                <span className={s.youN}>{t("jbRank").replace("{n}", String(rank))}</span>
                <span className={s.youXp} data-desk-xp={xp}>
                  {top
                    ? `${xp} XP · ${t("jbTop")}`
                    : t("jbXp").replace("{xp}", String(xp)).replace("{next}", String(RANK_XP[rank]))}
                </span>
              </div>
              <div className={s.bar}>
                <i style={{ width: `${Math.round(rankProgress(xp) * 100)}%` }} />
              </div>
              {!top && (
                <div className={s.kept} data-desk-next="">
                  {t("jbNext").replace("{title}", d.ranks[rank][L])} —{" "}
                  {t("jbPayUp").replace("{n}", String(Math.round(RANK_PAY[rank] * 100)))}
                  {perk ? ` · ${perk}` : ""}
                </div>
              )}
            </div>

            <div className={`l-cap ${s.sec}`}>{tt("pay")}</div>
            <div className={s.deskRow} data-desk-paid="">
              {paid?.total
                ? t("jbPaid").replace("{today}", fmtMoney(paid.today)).replace("{total}", fmtMoney(paid.total))
                : tt("none")}
            </div>

            <div className={`l-cap ${s.sec}`}>{tt("duty")}</div>
            <div className={s.deskRow} data-desk-duty={mine.onDuty ? "on" : "off"}>
              <span className={mine.onDuty ? s.onDuty : undefined}>{mine.onDuty ? t("jbOnDuty") : t("jbOffDuty")}</span>
              <button
                type="button"
                className={mine.onDuty ? s.later : s.hire}
                onClick={() => w.send("jobs:duty", { job, on: !mine.onDuty })}
                data-testid="desk-duty"
              >
                {mine.onDuty ? t("jbGoOff") : t("jbGoOn")}
              </button>
            </div>

            {quitting ? (
              <div className={s.blocked} data-desk-quit-sure="">
                {t("jbQuitSure").replace("{job}", d.name[L])}
                <div className={s.foot}>
                  <button
                    type="button"
                    className={s.later}
                    onClick={() => {
                      setQuitting(false);
                      w.send("jobs:quit", { job });
                    }}
                    data-testid="desk-quit-yes"
                  >
                    {t("jbQuitYes")}
                  </button>
                  <button type="button" className={s.hire} onClick={() => setQuitting(false)}>
                    {t("jbKeep")}
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className={`${ps.scroll} ${s.board}`} data-desk-board={job}>
            {Board()}
          </div>
        )}

        <footer className={s.foot}>
          {page === "job" && !quitting && (
            <button type="button" className={s.later} onClick={() => setQuitting(true)} data-testid="desk-quit">
              {t("jbQuit")}
            </button>
          )}
          <button type="button" className={s.later} onClick={close} data-testid="desk-close">
            <span className="l-key sm">Esc</span>
            {tt("close")}
          </button>
        </footer>
      </section>
    </div>
  );
}
