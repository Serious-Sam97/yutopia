import {
  hireWhy,
  JOB_IDS,
  JOBS,
  type JobId,
  type JobState,
  RANK_PAY,
  RANK_XP,
  rankOf,
  rankProgress,
} from "@yutopia/shared/jobs";

// (docs/plan/156-depots-and-job-offer.md, phase B — F3a, F4a) The job's offer, read at its place before the hire: what
// it is, where it hires, the five ranks (the XP each starts at, what each opens, the pay over the first's), my rank if
// I've held it before (kept), the rules, and whether I can take it now. Pure: the panel (components/hud/JobOffer.tsx)
// only draws it. The pay's § per task is each job's own and the Economy's scale is the server's (admins only), so the
// ranks show their bonus over the first, as the phone's Jobs does.

const WORDS = {
  base: ["Base pay", "Pagamento base"],
  up: ["+{n}% pay", "+{n}% de pagamento"],
  onlyPay: ["Only the pay", "Só o pagamento"],
  soon: ["Not hiring yet.", "Ainda não contrata."],
  held: ["You already work here.", "Você já trabalha aqui."],
  apart: [
    "You're in the {job} job: nobody's both police and a criminal. Quit it first (phone → Jobs).",
    "Você está em {job}: ninguém é policial e criminoso ao mesmo tempo. Peça demissão antes (celular → Empregos).",
  ],
  ruleDuty: [
    "Hired here, you're on duty at once. Go on duty only at the {place}; off duty anywhere, from the phone.",
    "Contratado aqui, você já entra em serviço. Entre em serviço só em: {place}; saia de serviço em qualquer lugar, pelo celular.",
  ],
  rulePay: [
    "Tasks pay (and count XP) only on duty, into the bank. A rank's reached by XP: its pay and what it opens come with it.",
    "As tarefas só pagam (e contam XP) em serviço, direto no banco. Cada nível vem com XP: o pagamento e o que ele libera vêm junto.",
  ],
  ruleApart: ["Police and criminal: never both.", "Polícia e criminoso: nunca os dois."],
  ruleMany: [
    "Any other jobs alongside. Quit any time from the phone — your rank's kept.",
    "Outros empregos junto, quantos quiser. Peça demissão quando quiser pelo celular — seu nível fica guardado.",
  ],
} as const;

export interface OfferRank {
  /** 1–5 */
  n: number;
  title: string;
  /** the XP it starts at */
  xp: number;
  /** what it opens ("Only the pay" when nothing new) */
  perk: string;
  /** whether it opens something new (not just the pay) */
  opens: boolean;
  /** its pay over the first rank's ("Base pay" for the first) */
  pay: string;
  /** the rank I'd be at (my kept XP's; the first when new) */
  mine: boolean;
  /** one I've already passed */
  passed: boolean;
}

export interface Offer {
  job: JobId;
  name: string;
  blurb: string;
  /** where it hires you (null: it doesn't yet) */
  place: string | null;
  ranks: OfferRank[];
  /** my rank there, if I've held the job before and earned XP (kept since I quit) */
  you: { rank: number; title: string; xp: number; next: number | null; progress: number } | null;
  /** why I can't take it now (null: I can) */
  blocked: { why: "soon" | "held" | "apart"; text: string } | null;
  rules: string[];
}

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** The offer of `job` to someone whose jobs (hired or once held) are `mine`, in pt or en. */
export function offerOf(job: JobId, mine: readonly JobState[], pt: boolean): Offer {
  const L = pt ? 1 : 0;
  const w = (k: keyof typeof WORDS, v: Record<string, string | number> = {}) => fill(WORDS[k][L], v);
  const d = JOBS[job];
  const kept = mine.find((j) => j.job === job);
  const xp = kept?.xp ?? 0;
  const at = rankOf(xp);
  const ranks: OfferRank[] = d.ranks.map((t, i) => {
    const perk = d.perks[i]?.[L] ?? "";
    return {
      n: i + 1,
      title: t[L],
      xp: RANK_XP[i] ?? 0,
      perk: perk || w("onlyPay"),
      opens: !!perk,
      pay: i === 0 ? w("base") : w("up", { n: Math.round((RANK_PAY[i] ?? 0) * 100) }),
      mine: i + 1 === at,
      passed: i + 1 < at,
    };
  });
  const held = mine.filter((j) => j.hired).map((j) => j.job);
  const why = d.place ? hireWhy(held, job) : "soon";
  const other = why === "apart" ? held.find((h) => hireWhy([h], job) === "apart") : undefined;
  const blocked: Offer["blocked"] =
    why === "soon"
      ? { why, text: w("soon") }
      : why === "held"
        ? { why, text: w("held") }
        : why === "apart"
          ? { why, text: w("apart", { job: other ? JOBS[other].name[L] : "" }) }
          : null;
  const place = d.place?.name[L] ?? null;
  const rules = [w("ruleDuty", { place: place ?? "" }), w("rulePay")];
  // (the police × criminal rule, said on the two it binds)
  if (JOB_IDS.some((o) => o !== job && hireWhy([o], job) === "apart")) rules.push(w("ruleApart"));
  rules.push(w("ruleMany"));
  return {
    job,
    name: d.name[L],
    blurb: d.blurb[L],
    place,
    ranks,
    // (held before and worked: its XP kept — an old entry with none is as new)
    you:
      kept && xp > 0
        ? {
            rank: at,
            title: d.ranks[at - 1][L],
            xp,
            next: at < RANK_XP.length ? RANK_XP[at] : null,
            progress: rankProgress(xp),
          }
        : null,
    blocked,
    rules,
  };
}
