import { contractPay, PAY as BUILD_PAY, YARD_PLANK } from "@yutopia/shared/builder";
import { CASE } from "@yutopia/shared/cases";
import { ORDER_PAY } from "@yutopia/shared/crime";
import type { JobId } from "@yutopia/shared/jobs";
import { PAY_A_STAR } from "@yutopia/shared/law";
import { KIND_NAME, LOAD_KINDS, priceOf } from "@yutopia/shared/transport";

// (docs/plan/150-jobs-core-quality.md, phase 8) Each job's base rates, as its plan's code pays them (rank 1, the
// Economy's scale 1 — the page shows them at rank 1 and 5 times the scale set): read from the shared numbers, never
// copied, so the page can't drift from the game.

export interface Rate {
  /** what's paid for (en, pt) */
  what: readonly [string, string];
  /** § at rank 1, scale 1 */
  base: number;
}

/** A transport load's base at a typical trip (1 km; food and parcels one drop, cargo a full truck of 6). */
const TRIP_KM = 1000;

export const RATES: Record<JobId, Rate[]> = {
  transport: LOAD_KINDS.map((k) => ({
    what: [`${KIND_NAME[k][0]}, 1 km`, `${KIND_NAME[k][1]}, 1 km`] as const,
    base: priceOf(k, TRIP_KM, k === "cargo" ? 6 : 1).pay,
  })),
  police: [{ what: ["An arrest, a star", "Uma prisão, por estrela"], base: PAY_A_STAR }],
  criminal: [
    { what: ["A car to order, unhurt", "Um carro sob encomenda, inteiro"], base: ORDER_PAY },
    { what: ["Hold-ups and tills: the cash taken", "Assaltos e caixas: o dinheiro levado"], base: 0 },
  ],
  builder: [
    { what: ["A contract (its base)", "Um contrato (a base)"], base: BUILD_PAY.base },
    { what: ["…and a piece built", "…e por peça construída"], base: BUILD_PAY.piece },
    { what: ["…or a piece knocked down", "…ou por peça demolida"], base: BUILD_PAY.demolish },
    { what: ["A 20-piece house, whole", "Uma casa de 20 peças, toda"], base: contractPay("build", 20) },
    { what: ["A plank sold at the yard", "Uma tábua vendida no pátio"], base: YARD_PLANK },
  ],
  detective: [{ what: ["A case solved, at best", "Um caso resolvido, no máximo"], base: CASE.pay }],
};
