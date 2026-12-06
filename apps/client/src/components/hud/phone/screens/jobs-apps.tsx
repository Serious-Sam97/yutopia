"use client";

import { JOBS, type JobId, rankOf } from "@yutopia/shared/jobs";
import { EXPRESS } from "@yutopia/shared/transport";
import type { ReactNode } from "react";
import { lang, useTr } from "@/lib/i18n";
import type { AppId } from "@/world/phone/store";
import { usePhone } from "@/world/phone/store";
import { useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import { appDef } from "../apps";
import s from "../phone.module.css";
import { cx, Head, Ic, Wallpaper } from "../ui";
import { BuilderBoard } from "./builder";
import { CrimeBurner } from "./crime";
import { DetectiveBoard } from "./detective";
import { type BoardPart, useJt } from "./job-words";
import { PoliceBoard } from "./police";
import { TransportBoard } from "./transport";

// (plan 173 phase 8) One app a job — Dispatch, the MDT, the burner, Works, Cases: on Home while I'm hired there (the
// server's hud.jobs). Its main loop first (the job's board, part "main"); the rest a level down behind More (view
// "more"). The counter's JobDesk shows the whole board ("all"). My rank, duty and quitting stay in the Jobs app.

const BOARD: Record<JobId, (part: BoardPart) => ReactNode> = {
  transport: (part) => <TransportBoard part={part} />,
  police: (part) => <PoliceBoard part={part} />,
  criminal: (part) => <CrimeBurner part={part} />,
  builder: (part) => <BuilderBoard part={part} />,
  detective: (part) => <DetectiveBoard part={part} />,
};

/** Whether the job's More has anything for me now (Dispatch's is the Fleet boss's call only). */
function useHasMore(job: JobId): boolean {
  const t = useHud((h) => h.transport);
  const onDuty = useHud((h) => !!h.jobs.find((j) => j.job === job)?.onDuty);
  if (job === "transport") return !!t?.duty && (t.rank ?? 0) >= EXPRESS.rank;
  if (job === "police") return onDuty;
  return true;
}

export function JobApp({ app, more }: { app: AppId; more?: boolean }) {
  const t = useTr();
  const jt = useJt();
  const w = useWorld();
  const ph = w?.phone;
  const wp = usePhone((p) => p.settings.wallpaper);
  const def = appDef(app);
  const job = def?.job;
  const mine = useHud((h) => (job ? h.jobs.find((j) => j.job === job && j.hired) : undefined));
  const hasMore = useHasMore(job ?? "transport");
  if (!ph || !def || !job) return null;
  const L = lang() === "pt" ? 1 : 0;
  const name = t(def.name);
  return (
    <>
      {app === "burner" ? <div className={s.burnerWall} /> : <Wallpaper id={wp} dim />}
      <div className={s.content}>
        <Head title={more ? jt("jaMoreOf", { job: name }) : name} ph={ph} />
        <div className={s.scroll} data-job-app={app} data-job-part={more ? "more" : "main"}>
          {!more && mine && (
            <div
              className={s.sub}
              style={{ margin: "2px 4px 6px", whiteSpace: "normal" }}
              data-job-app-duty={mine.onDuty ? "on" : "off"}
            >
              <span className={mine.onDuty ? s.onDuty : undefined}>
                {mine.onDuty ? jt("jaOnDuty") : jt("jaOffDuty")}
              </span>
              {" · "}
              {JOBS[job].ranks[rankOf(mine.xp) - 1]?.[L]}
            </div>
          )}
          {BOARD[job](more ? "more" : "main")}
          {!more && hasMore && (
            <div className={cx(s.glass, s.list)} style={{ marginTop: 8 }}>
              <button
                type="button"
                className={s.row}
                data-nav
                data-job-more={app}
                onClick={() => ph.go({ app, view: "more" })}
              >
                <span className={s.nm} style={{ flex: 1 }}>
                  {jt("jaMore")}
                </span>
                <Ic n="chev" size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
