import { describe, it, expect } from "vitest";
import { priceLines, policyFlags, marginOf, saleFromMargin, anchorMargin } from "../src/pricing/engine";
import { DEFAULT_RULES as R } from "../src/pricing/rules";
import type { Extraction, ResolvedLine } from "../src/types";

const ex = (over: Partial<Extraction> = {}): Extraction => ({ lines: [], historyRef: "none", variant: null, deadlineHours: null, urgent: false, competitor: null,
  asksLeadTime: false, asksValidityDays: null, customerReference: null, newClient: false, missingInfo: [], questionsFromClient: [], wantsCallback: false, ...over });
const line = (pa: number, packs: number, over: Partial<ResolvedLine> = {}): ResolvedLine => ({
  index: 0, request: { raw: "x", subfamily: "Vis métaux", norm: null, diameter: 8, length: 30, material: "Inox A2", keywords: [], qty: packs, qtyUnit: "pack", confidence: 1, fromHistory: false },
  equivalenceKey: "k", matchConfidence: 1, matchWhy: [], alternatives: [], qtyPacks: packs, qtyPieces: packs * 100, qtyNote: null, availability: null,
  chosen: { sapRef: "SAP-1", supplier: "S", supplierRef: null, label: "vis", family: "Visserie", subfamily: "Vis métaux", diameter: 8, length: 30, material: "Inox A2", finish: null, norm: null,
    packSize: 100, saleUnit: "boîte", purchasePrice: pa, stock: 100, leadTimeDays: 3, equivalenceKey: "k", choiceWhy: [] }, ...over });

describe("margin convention", () => {
  it("matches the history formula (PV-PA)/PV", () => {
    expect(marginOf(15.36, 18.63)).toBeCloseTo(0.17552, 4); // DEV-26-0051
    expect(saleFromMargin(100, 0.3)).toBeCloseTo(142.86, 2);
  });
});

describe("priceLines", () => {
  it("defaults to the 30 % target without history", () => {
    const p = priceLines({ rules: R, client: null, lines: [line(100, 1)], extraction: ex(), history: [], segmentOf: () => undefined });
    expect(p.lines[0].margin).toBeCloseTo(0.3, 3);
  });
  it("applies volume tiers (-3 pts ≥ 20, -5 pts ≥ 50)", () => {
    const p20 = priceLines({ rules: R, client: null, lines: [line(100, 20)], extraction: ex(), history: [], segmentOf: () => undefined });
    const p50 = priceLines({ rules: R, client: null, lines: [line(100, 50)], extraction: ex(), history: [], segmentOf: () => undefined });
    expect(p20.lines[0].margin).toBeCloseTo(0.27, 3);
    expect(p50.lines[0].margin).toBeCloseTo(0.25, 3);
  });
  it("adds urgency and uses the client's won-quote median as anchor", () => {
    const hist = [0.2, 0.22, 0.24].map((m, i) => ({ quoteNo: `Q${i}`, date: new Date(), clientId: "C1", sapRef: "x", margin: m, status: "Gagné", unitSale: 1, qtyPacks: 1 }));
    const client = { id: "C1", segment: "BTP", traits: ["often_urgent"] };
    expect(anchorMargin(R, client, hist, () => "BTP").margin).toBeCloseTo(0.22, 5);
    const p = priceLines({ rules: R, client, lines: [line(100, 1)], extraction: ex({ urgent: true }), history: hist, segmentOf: () => "BTP" });
    expect(p.lines[0].margin).toBeCloseTo(0.27, 3); // 22 + 5 (often urgent)
  });
  it("never aligns on a competitor below the 10 % floor", () => {
    const p = priceLines({ rules: R, client: null, lines: [line(100, 1)], extraction: ex({ competitor: { name: "X", discountPct: 30, scope: null } }), history: [], segmentOf: () => undefined });
    expect(p.lines[0].margin).toBeGreaterThanOrEqual(0.1 - 1e-9);
    expect(p.lines[0].explanation.join(" ")).toMatch(/impossible/);
  });
});

describe("policyFlags", () => {
  it("requires Marc above 5 000 € HT or below 15 % margin", () => {
    const big = priceLines({ rules: R, client: null, lines: [line(300, 20)], extraction: ex(), history: [], segmentOf: () => undefined });
    expect(policyFlags(R, big, ex()).needsManager).toBe(true);
    const low = priceLines({ rules: R, client: null, lines: [line(100, 1)], extraction: ex(), history: [], segmentOf: () => undefined, marginOverrides: { 0: 0.12 } });
    expect(policyFlags(R, low, ex()).managerReasons.join(" ")).toMatch(/15/);
    const ok = priceLines({ rules: R, client: null, lines: [line(10, 1)], extraction: ex(), history: [], segmentOf: () => undefined });
    expect(policyFlags(R, ok, ex()).needsManager).toBe(false);
  });
  it("flags lines without product or quantity for clarification", () => {
    const p = priceLines({ rules: R, client: null, lines: [line(10, 1, { chosen: null })], extraction: ex(), history: [], segmentOf: () => undefined });
    expect(policyFlags(R, p, ex()).needsClarification).toBe(true);
  });
});
