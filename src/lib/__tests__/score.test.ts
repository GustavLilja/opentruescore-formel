// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { type Analysis, type ReviewInput, RULES, patternReduction, receipt, storeScore, weighReview } from "../score";

const noFacts = { promisedShipBy: null, shippedAt: null, promisedDeliveryBy: null, deliveredAt: null };
const analysis = (a: Partial<Analysis> = {}): Analysis => ({
  negativeTopics: [], positiveTopics: [], deliveryFault: "none", specificity: 1, hostility: 0, needsHuman: false, model: "test", ...a,
});
const review = (r: Partial<ReviewInput> = {}): ReviewInput => ({
  rating: 1, causes: [], productRating: null, serviceRating: null, analysis: analysis(), facts: noFacts,
  deviations: [], ownDeviation: null, duplicateText: false, ...r,
});
const d = (s: string) => new Date(s);

describe("missnöjda kunder", () => {
  it("ett lågt betyg räknas fullt", () => {
    expect(weighReview(review())).toEqual({ weight: 1, storeRating: 1, reasons: [] });
  });
  it("arg men konkret räknas fullt", () => {
    expect(weighReview(review({ analysis: analysis({ hostility: 2, specificity: 2 }) })).weight).toBe(1);
  });
  it("otur med dåliga företag straffas inte: andra tycker likadant", () => {
    expect(patternReduction(Array(12).fill(-0.3), -0.3)).toBe(0);
  });
  it("för få omdömen ger ingen slutsats", () => {
    expect(patternReduction([-3, -3, -3, -3], -3)).toBe(0);
  });
});

describe("troll", () => {
  const troll = { deviations: Array(10).fill(-3), ownDeviation: -3 };
  it("viktas ner men aldrig till noll", () => {
    const w = weighReview(review({ ...troll, duplicateText: true, analysis: analysis({ hostility: 2, specificity: 0 }) }));
    expect(w.weight).toBe(RULES.floor);
    expect(w.reasons.map((r) => r.code)).toEqual(["pattern", "abuse", "duplicate"]);
  });
  it("konkret text halverar avdraget", () => {
    expect(weighReview(review({ ...troll, analysis: analysis({ specificity: 2 }) })).weight).toBeCloseTo(0.65);
  });
  it("ett normalt betyg från samma person räknas fullt", () => {
    expect(patternReduction([...Array(9).fill(-3), 0], 0)).toBe(0);
  });
  it("samma regel åt andra hållet", () => {
    expect(patternReduction(Array(10).fill(2), 2)).toBe(patternReduction(Array(10).fill(-2), -2));
  });
});

describe("leverans", () => {
  const late = {
    promisedShipBy: d("2026-12-02"), shippedAt: d("2026-12-01"),
    promisedDeliveryBy: d("2026-12-05"), deliveredAt: d("2026-12-12"),
  };
  it("gott vin, dålig leverans: företaget bedöms mest på vinet", () => {
    const w = weighReview(review({ rating: 2, causes: ["delivery"], productRating: 5, serviceRating: 5, facts: late }));
    expect(w.storeRating).toBeCloseTo(3.8);
    expect(w.weight).toBe(1);
  });
  it("utan delbetyg sänks vikten", () => {
    const a = analysis({ negativeTopics: ["delivery"], positiveTopics: ["product"], deliveryFault: "carrier" });
    expect(weighReview(review({ rating: 2, analysis: a })).weight).toBe(RULES.outsideFactor);
  });
  it("företaget skickade för sent: räknas fullt", () => {
    const facts = { ...late, shippedAt: d("2026-12-09") };
    expect(weighReview(review({ causes: ["delivery"], facts })).weight).toBe(1);
  });
  it("dålig packning är företagets ansvar även när frakten blev sen", () => {
    const a = analysis({ negativeTopics: ["delivery"], deliveryFault: "store" });
    expect(weighReview(review({ analysis: a, facts: late })).weight).toBe(1);
  });
  it("kundens eget svar går före textanalysen", () => {
    const a = analysis({ negativeTopics: ["delivery"], deliveryFault: "carrier" });
    expect(weighReview(review({ causes: ["product"], analysis: a })).weight).toBe(1);
  });
  it("beröm enbart för fraktbolaget räknas också mindre", () => {
    const a = analysis({ positiveTopics: ["delivery"], deliveryFault: "carrier" });
    expect(weighReview(review({ rating: 5, analysis: a })).weight).toBe(RULES.outsideFactor);
  });
});

describe("något företaget inte styr över", () => {
  it("bra e-handlare, krånglig betaltjänst: företaget bedöms mest på vara och service", () => {
    const w = weighReview(review({ rating: 1, causes: ["external"], productRating: 5, serviceRating: 4 }));
    expect(w.storeRating).toBeCloseTo(0.6 * 4.5 + 0.4);
    expect(w).toMatchObject({ weight: 1, reasons: [{ code: "external_aspects" }] });
  });
  it("utan delbetyg sänks vikten, åt båda håll", () => {
    expect(weighReview(review({ analysis: analysis({ negativeTopics: ["external"] }) })).weight).toBe(RULES.outsideFactor);
    expect(weighReview(review({ rating: 5, analysis: analysis({ positiveTopics: ["external"] }) })).weight).toBe(RULES.outsideFactor);
  });
  it("nämns även service räknas omdömet fullt", () => {
    expect(weighReview(review({ analysis: analysis({ negativeTopics: ["external", "service"] }) })).weight).toBe(1);
    expect(weighReview(review({ causes: ["external", "product"] })).weight).toBe(1);
  });
  it("ursäktar inte en leverans som företaget själv orsakade", () => {
    const facts = { ...noFacts, promisedShipBy: d("2026-12-02"), shippedAt: d("2026-12-09") };
    expect(weighReview(review({ causes: ["delivery", "external"], facts })).weight).toBe(1);
  });
});

describe("företagsbetyg", () => {
  const now = d("2026-12-16");
  const many = (n: number, storeRating: number, createdAt = now) => Array.from({ length: n }, () => ({ weight: 1, storeRating, createdAt }));
  it("inget betyg med för få omdömen", () => expect(storeScore(many(4, 5), now)).toBeNull());
  it("fem femmor räcker inte till en femma", () => expect(storeScore(many(5, 5), now)).toBeCloseTo(4.25));
  it("nya omdömen väger tyngre", () => {
    expect(storeScore([...many(20, 1, d("2023-01-01")), ...many(20, 5)], now)!).toBeGreaterThan(4);
  });
});

describe("kvittot", () => {
  const now = d("2026-12-16");
  const r = (rating: number, o: object = {}) => ({ rating, storeRating: rating, weight: 1, reasons: [], createdAt: d("2026-11-01"), ...o });
  it("raderna summerar exakt till betyget", () => {
    const rs = [r(5), r(5), r(4), r(3, { createdAt: d("2024-01-01") }), r(5),
      r(1, { weight: 0.35, reasons: [{ code: "pattern", factor: 0.35, text: "" }] }),
      r(2, { storeRating: 3.8, reasons: [{ code: "carrier_aspects", factor: 1, text: "" }] })];
    const k = receipt(rs, now)!;
    expect(Math.round(k.lines.reduce((a, l) => a + l.amount, 0) * 100)).toBe(Math.round(k.total * 100));
    expect(k.total).toBeCloseTo(storeScore(rs, now)!, 2);
    expect(k.lines.find((l) => l.code === "patterns")!.amount).toBeGreaterThan(0);
    expect(k.lines.find((l) => l.code === "delivery")!.amount).toBeGreaterThan(0);
  });
  it("inget kvitto utan betyg", () => expect(receipt([r(5)], now)).toBeNull());
});
