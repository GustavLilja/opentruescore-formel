// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 OpenTrueScore. https://github.com/GustavLilja/opentruescore-formel
/**
 * OpenTrueScore-formeln. Ren logik utan databas eller AI, så att vem som helst kan granska den.
 * Ändras något här: höj FORMULA_VERSION och uppdatera docs/formel.md. Sidan /sa-raknar-vi läser konstanterna.
 *
 * Grundregler:
 *  - Ett lågt betyg sänker aldrig vikten i sig. Bara mönster gör det, och reglerna gäller åt båda håll.
 *  - Företagets betalning eller ägare finns inte med som indata.
 *  - Varje justering ger en anledning som visas publikt.
 */
export const FORMULA_VERSION = "1.1";

export const RULES = {
  /** Lägsta vikt ett publicerat omdöme kan få. Aldrig noll. */
  floor: 0.2,
  /** Recensentmönster: så många jämförbara omdömen krävs innan vi drar någon slutsats. */
  patternMinReviews: 5,
  /** Ett företag är jämförbart först när så här många ANDRA har betygsatt den. */
  patternMinOthers: 5,
  /** Snittavvikelse från andra kunder, i stjärnor, där mönstret börjar räknas. */
  patternMinDeviation: 1,
  /** Andel av omdömena som måste avvika åt samma håll. */
  patternMinShare: 0.8,
  patternMaxReduction: 0.7,
  /** Konkret text halverar avdraget: även en sträng kund kan ha rätt. */
  patternSpecificRelief: 0.5,
  abuseFactor: 0.6,
  duplicateFactor: 0.5,
  /** Felet låg hos någon annan: fraktbolaget, betaltjänsten eller ett annat företag. */
  outsideFactor: 0.4,
  deliveryUnclearFactor: 0.7,
  /** Andel av företagsbetyget som tas från vara/service när någon annan orsakade problemet. */
  aspectShare: 0.6,
  halfLifeDays: 540,
  priorMean: 3.5,
  priorWeight: 5,
  minReviewsForScore: 5,
} as const;

/** external = något företaget inte styr över, till exempel betaltjänsten, eller att omdömet egentligen gäller ett annat företag. */
export const CAUSES = ["product", "service", "delivery", "external", "other"] as const;
export type Cause = (typeof CAUSES)[number];

export type Analysis = {
  negativeTopics: Cause[];
  positiveTopics: Cause[];
  /** Vem texten pekar ut för ett leveransproblem. */
  deliveryFault: "store" | "carrier" | "unclear" | "none";
  /** 0 = inga konkreta uppgifter, 2 = tydliga händelser, datum, varor. */
  specificity: 0 | 1 | 2;
  /** 0 = saklig, 1 = arg, 2 = enbart påhopp eller hot. */
  hostility: 0 | 1 | 2;
  needsHuman: boolean;
  model: string;
};

export type DeliveryFacts = {
  promisedShipBy: Date | null;
  shippedAt: Date | null;
  promisedDeliveryBy: Date | null;
  deliveredAt: Date | null;
};

export type ReviewInput = {
  rating: number;
  causes: Cause[];
  productRating: number | null;
  serviceRating: number | null;
  analysis: Analysis | null;
  facts: DeliveryFacts;
  /** Recensentens avvikelser mot andra kunders snitt, en per jämförbart företag (inklusive detta). */
  deviations: number[];
  /** Detta omdömes avvikelse, null om företaget har för få andra omdömen. */
  ownDeviation: number | null;
  duplicateText: boolean;
};

export type Reason = { code: string; factor: number; text: string };
export type Weighted = { weight: number; storeRating: number; reasons: Reason[] };

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const only = (topics: Cause[], t: Cause) => topics.length === 1 && topics[0] === t;

/** Vad omdömet handlar om. Kundens eget svar går före textanalysen. */
const topicsOf = (r: Pick<ReviewInput, "rating" | "causes" | "analysis">): Cause[] =>
  r.causes.length ? r.causes : ((r.rating <= 3 ? r.analysis?.negativeTopics : r.analysis?.positiveTopics) ?? []);

/** Gäller omdömet bara leveransen? Då räknas det i leveransbetyget. */
export const isDeliveryOnly = (r: Pick<ReviewInput, "rating" | "causes" | "analysis">): boolean => only(topicsOf(r), "delivery");

/** Vem ansvarar? Fakta om frakten går före texten. */
export function deliveryResponsibility(
  facts: DeliveryFacts,
  analysis: Analysis | null,
): { who: "store" | "carrier" | "unclear"; basis: "facts" | "text" | "none" } {
  const { promisedShipBy, shippedAt, promisedDeliveryBy, deliveredAt } = facts;
  if (promisedShipBy && shippedAt && shippedAt > promisedShipBy) return { who: "store", basis: "facts" };
  // Dålig packning eller fel vara är företagets ansvar även om paketet skickades i tid.
  if (analysis?.deliveryFault === "store") return { who: "store", basis: "text" };
  if (promisedShipBy && shippedAt && promisedDeliveryBy && deliveredAt && deliveredAt > promisedDeliveryBy)
    return { who: "carrier", basis: "facts" };
  if (analysis?.deliveryFault === "carrier") return { who: "carrier", basis: "text" };
  return { who: "unclear", basis: "none" };
}

/** 0–patternMaxReduction. Jämför med andra kunder i samma företag, så att otur med dåliga företag inte straffas. */
export function patternReduction(deviations: number[], ownDeviation: number | null): number {
  if (deviations.length < RULES.patternMinReviews || ownDeviation === null) return 0;
  const avg = mean(deviations);
  const sign = Math.sign(avg);
  // Bara omdömen som själva följer mönstret påverkas: en sträng kunds femma räknas fullt.
  if (Math.abs(avg) < RULES.patternMinDeviation || ownDeviation * sign < 1) return 0;
  const share = deviations.filter((d) => d * sign >= 1).length / deviations.length;
  if (share < RULES.patternMinShare) return 0;
  const strength = clamp((Math.abs(avg) - RULES.patternMinDeviation) / 1.5, 0, 1);
  const evidence = clamp(deviations.length / 10, 0.5, 1);
  return RULES.patternMaxReduction * strength * evidence;
}

export function weighReview(r: ReviewInput): Weighted {
  const reasons: Reason[] = [];
  let storeRating = r.rating;
  const specific = (r.analysis?.specificity ?? 0) === 2;

  let reduction = patternReduction(r.deviations, r.ownDeviation);
  if (reduction > 0) {
    if (specific) reduction *= RULES.patternSpecificRelief;
    reasons.push({
      code: "pattern",
      factor: 1 - reduction,
      text:
        `Recensenten sätter nästan alltid ${r.ownDeviation! < 0 ? "lägre" : "högre"} betyg än andra kunder i samma företag.` +
        (specific ? " Avdraget är halverat eftersom texten är konkret." : ""),
    });
  }
  if (r.analysis?.hostility === 2 && r.analysis.specificity === 0)
    reasons.push({
      code: "abuse",
      factor: RULES.abuseFactor,
      text: "Texten innehåller påhopp men inget om vad som hände.",
    });
  if (r.duplicateText)
    reasons.push({
      code: "duplicate",
      factor: RULES.duplicateFactor,
      text: "Samma text finns i ett tidigare omdöme.",
    });

  // Bara sådant som någon annan kan ha orsakat. Nämns även varan eller servicen räknas omdömet fullt.
  const topics = topicsOf(r);
  if (topics.length && topics.every((t) => t === "delivery" || t === "external")) {
    const delivery = topics.includes("delivery");
    const { who, basis } = delivery ? deliveryResponsibility(r.facts, r.analysis) : { who: "external" as const, basis: "text" as const };
    const aspects = [r.productRating, r.serviceRating].filter((x): x is number => x !== null);
    const what = who === "external" ? "något som företaget inte styr över, enligt kunden"
      : `fraktbolaget, ${basis === "facts" ? "enligt säljarens fraktdata" : "enligt kundens text"}`;
    const also = only(topics, "delivery") ? " Leveransen räknas fullt i leveransbetyget." : "";
    if ((who === "carrier" || who === "external") && aspects.length) {
      storeRating = RULES.aspectShare * mean(aspects) + (1 - RULES.aspectShare) * r.rating;
      reasons.push({
        code: `${who}_aspects`,
        factor: 1,
        text: `Omdömet gäller ${what}. Företaget bedöms mest på kundens betyg för vara och service.${also}`,
      });
    } else if (who === "carrier" || who === "external") {
      reasons.push({ code: who, factor: RULES.outsideFactor, text: `Omdömet gäller ${what}. Det räknas mindre för företaget.${also}` });
    } else if (who === "unclear") {
      reasons.push({
        code: "delivery_unclear",
        factor: RULES.deliveryUnclearFactor,
        text: `Omdömet gäller leveransen och det är oklart vem som ansvarar.${also}`,
      });
    }
  }

  const weight = Math.max(RULES.floor, reasons.reduce((w, x) => w * x.factor, 1));
  return { weight, storeRating, reasons };
}

export type Scorable = { weight: number; storeRating: number; createdAt: Date };

export const recency = (createdAt: Date, now: Date) =>
  0.5 ** (Math.max(0, now.getTime() - createdAt.getTime()) / 86_400_000 / RULES.halfLifeDays);

/** Viktat snitt som dras mot 3,5 tills underlaget räcker. null = för få omdömen för ett betyg. */
export function storeScore(reviews: Scorable[], now = new Date()): number | null {
  if (reviews.length < RULES.minReviewsForScore) return null;
  let sum = RULES.priorMean * RULES.priorWeight;
  let total: number = RULES.priorWeight;
  for (const r of reviews) {
    const w = r.weight * recency(r.createdAt, now);
    sum += w * r.storeRating;
    total += w;
  }
  return sum / total;
}

export type ScoreLine = { code: "raw" | "patterns" | "delivery" | "age" | "caution"; amount: number };

/**
 * Betyget som ett kvitto: råsnittet, varje justering och summan, i hundradelar.
 * Raderna summerar alltid exakt till `total`, eftersom skillnaderna tas mellan avrundade mellansummor.
 */
export function receipt(
  reviews: (Scorable & { rating: number; reasons: Reason[] })[],
  now = new Date(),
): { lines: ScoreLine[]; total: number } | null {
  const total = storeScore(reviews, now);
  if (total === null) return null;
  const PATTERNS = ["pattern", "abuse", "duplicate"];
  const wavg = (f: (r: (typeof reviews)[number]) => [weight: number, value: number]) => {
    const xs = reviews.map(f);
    return xs.reduce((a, [w, v]) => a + w * v, 0) / xs.reduce((a, [w]) => a + w, 0);
  };
  const patternWeight = (r: (typeof reviews)[number]) =>
    Math.max(RULES.floor, r.reasons.filter((x) => PATTERNS.includes(x.code)).reduce((w, x) => w * x.factor, 1));
  const sums = [
    wavg((r) => [1, r.rating]),
    wavg((r) => [patternWeight(r), r.rating]),
    wavg((r) => [r.weight, r.storeRating]),
    wavg((r) => [r.weight * recency(r.createdAt, now), r.storeRating]),
    total,
  ].map((x) => Math.round(x * 100));
  const codes = ["raw", "patterns", "delivery", "age", "caution"] as const;
  return {
    lines: codes.map((code, i) => ({ code, amount: (i ? sums[i] - sums[i - 1] : sums[0]) / 100 })),
    total: sums[4] / 100,
  };
}
