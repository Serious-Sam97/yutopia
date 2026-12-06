import { useCallback } from "react";
import { addStrings, useTr } from "@/lib/i18n";
import { JOB_STRINGS, type JobKey } from "@/lib/i18n-jobs";

// (plan 173 phase 8) The job boards' words: added when a board loads (the phone's chunk, or the counter's JobDesk).
addStrings(JOB_STRINGS, "jobs");

/** Which of a board a screen shows: its main loop (the job's app), the rest (the app's "More"), or all (the counter). */
export type BoardPart = "main" | "more" | "all";

/** tr for the job keys, with "{x}" filled */
export function useJt(): (k: JobKey, v?: Record<string, string | number>) => string {
  const t = useTr();
  return useCallback(
    (k: JobKey, v?: Record<string, string | number>) =>
      v ? t(k).replace(/\{(\w+)\}/g, (m, n) => (n in v ? String(v[n]) : m)) : t(k),
    [t],
  );
}
