/**
 * Deterministic, explainable pricing. No LLM here: every number is traceable to a rule or to history.
 * Margin convention = (PV - PA) / PV, which is how Acme's quote history computes "Marge %"
 * (e.g. DEV-26-0051: (18.63-15.36)/18.63 = 17.55 %).
 */
import type { PricingRules } from "./rules";
import type { Extraction, Flags, PricedLine, ResolvedLine } from "../types";
import { round2, pct } from "../lib/normalize";

export interface HistoryRow { quoteNo: string; date: Date; clientId: string; sapRef: string; margin: number; status: string; unitSale: number; qtyPacks: number }
export interface ClientCtx { id: string; segment: string; traits: string[] }

export const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** rounded UP to the cent so rounding can never push the margin under its target (e.g. the 10 % floor) */
export const saleFromMargin = (pa: number, m: number) => Math.ceil(pa / (1 - m) * 100 - 1e-6) / 100;
export const marginOf = (pa: number, pv: number) => (pv - pa) / pv;

export function anchorMargin(rules: PricingRules, client: ClientCtx | null, history: HistoryRow[], segmentOf: (clientId: string) => string | undefined) {
  const won = history.filter((h) => h.status === "Gagné");
  if (client) {
    const mine = won.filter((h) => h.clientId === client.id).map((h) => h.margin);
    if (mine.length >= rules.minHistoryForClientAnchor)
      return { margin: median(mine), why: `ancre ${pct(median(mine))} = médiane des ${mine.length} devis gagnés du client` };
    const seg = won.filter((h) => segmentOf(h.clientId) === client.segment).map((h) => h.margin);
    if (seg.length >= 3)
      return { margin: median(seg), why: `ancre ${pct(median(seg))} = médiane des ${seg.length} devis gagnés du segment ${client.segment}` };
  }
  return { margin: rules.targetMargin, why: `ancre ${pct(rules.targetMargin)} = marge cible Acme (pas d'historique exploitable)` };
}

export function priceLines(args: {
  rules: PricingRules; client: ClientCtx | null; lines: ResolvedLine[]; extraction: Extraction;
  history: HistoryRow[]; segmentOf: (clientId: string) => string | undefined;
  marginOverrides?: Record<number, number>;
}): { lines: PricedLine[]; totalHt: number; totalPurchase: number; margin: number } {
  const { rules, client, lines, extraction, history, segmentOf } = args;
  const anchor = anchorMargin(rules, client, history, segmentOf);
  const urgent = extraction.urgent || (extraction.deadlineHours != null && extraction.deadlineHours <= rules.urgentHours);

  const priced: PricedLine[] = lines.map((l) => {
    if (!l.chosen || !l.qtyPacks) {
      return { ...l, margin: 0, unitPurchase: 0, unitSale: 0, amount: 0, explanation: ["non chiffré : produit ou quantité à confirmer"] };
    }
    const pa = l.chosen.purchasePrice;
    const exp: string[] = [];
    let m: number;
    if (l.historyPrice && (extraction.historyRef === "same_price" || extraction.historyRef === "same_as_last")) {
      m = Math.max(l.historyPrice.margin, rules.minMargin);
      exp.push(`reprise de la marge du devis ${l.historyPrice.quoteNo} (${l.historyPrice.date}) : ${pct(l.historyPrice.margin)}`);
    } else {
      m = anchor.margin;
      exp.push(anchor.why);
      const tier = rules.volumeTiers.find((t) => l.qtyPacks! >= t.minPacks);
      if (tier) { m += tier.pts; exp.push(`${(tier.pts * 100).toFixed(0)} pts remise volume (≥ ${tier.minPacks} cond.)`); }
      if (urgent) {
        const pts = client?.traits.includes("often_urgent") ? rules.urgencyPtsOftenUrgent : rules.urgencyPts;
        m += pts; exp.push(`+${(pts * 100).toFixed(0)} pts urgence (< ${rules.urgentHours} h)`);
      }
      if (client?.traits.includes("price_sensitive")) { m += rules.priceSensitivePts; exp.push(`${(rules.priceSensitivePts * 100).toFixed(0)} pts client très sensible au prix`); }
    }

    // Competitor alignment (never below floor)
    const c = extraction.competitor;
    if (c?.discountPct && competitorApplies(c.scope, l)) {
      const ourPv = saleFromMargin(pa, clamp(m, rules.minMargin, rules.maxMargin));
      const targetPv = ourPv * (1 - c.discountPct / 100);
      const mAligned = marginOf(pa, targetPv);
      if (mAligned >= rules.minMargin) {
        exp.push(`alignement concurrent ${c.name ?? ""} -${c.discountPct} % possible : marge ${pct(mAligned)} (au-dessus du plancher) — à confirmer par le commercial`);
        m = mAligned;
      } else {
        exp.push(`alignement concurrent -${c.discountPct} % impossible : marge ${pct(mAligned)} < plancher ${pct(rules.minMargin)} ; prix plancher proposé`);
        m = rules.minMargin;
      }
    }

    if (args.marginOverrides?.[l.index] != null) {
      m = args.marginOverrides[l.index];
      exp.push(`marge forcée par validation humaine : ${pct(m)}`);
    }
    const mClamped = clamp(m, args.marginOverrides?.[l.index] != null ? 0 : rules.minMargin, rules.maxMargin);
    if (mClamped !== m) exp.push(`bornée à ${pct(mClamped)} (fourchette ${pct(rules.minMargin)}–${pct(rules.maxMargin)})`);
    const pv = saleFromMargin(pa, mClamped);
    const realM = marginOf(pa, pv);
    exp.push(`PV = PA ${pa.toFixed(2)} € / (1 − ${pct(mClamped)}) = ${pv.toFixed(2)} € / ${l.chosen.saleUnit} de ${l.chosen.packSize}`);
    return { ...l, margin: realM, unitPurchase: pa, unitSale: pv, amount: round2(pv * l.qtyPacks), explanation: exp };
  });

  const totalHt = round2(priced.reduce((s, l) => s + l.amount, 0));
  const totalPurchase = round2(priced.reduce((s, l) => s + (l.amount ? l.unitPurchase * (l.qtyPacks ?? 0) : 0), 0));
  return { lines: priced, totalHt, totalPurchase, margin: totalHt ? (totalHt - totalPurchase) / totalHt : 0 };
}

function competitorApplies(scope: string | null, l: ResolvedLine): boolean {
  if (!scope) return true;
  const s = scope.toLowerCase();
  const hay = `${l.request.raw} ${l.chosen?.label ?? ""} ${l.chosen?.subfamily ?? ""}`.toLowerCase();
  return s.split(/[\s,]+/).filter((w) => w.length > 3).some((w) => hay.includes(w.replace(/s$/, "")));
}

export function policyFlags(rules: PricingRules, p: { lines: PricedLine[]; totalHt: number; margin: number }, extraction: Extraction): Flags {
  const managerReasons: string[] = [];
  const clarificationReasons: string[] = [];
  const low = p.lines.filter((l) => l.amount > 0 && l.margin < rules.managerMarginBelow);
  if (low.length) managerReasons.push(`${low.length} ligne(s) sous ${pct(rules.managerMarginBelow)} de marge`);
  if (p.totalHt > rules.managerAmountAbove) managerReasons.push(`montant ${p.totalHt.toFixed(2)} € HT > ${rules.managerAmountAbove} €`);
  if (p.totalHt > 0 && p.margin < rules.managerMarginBelow) managerReasons.push(`marge globale ${pct(p.margin)} < ${pct(rules.managerMarginBelow)}`);
  const belowFloor = p.lines.some((l) => l.amount > 0 && l.margin < rules.minMargin - 1e-9);
  if (belowFloor) managerReasons.push(`ligne sous le plancher ${pct(rules.minMargin)} : validation de Marc obligatoire`);

  for (const l of p.lines) {
    if (!l.chosen) clarificationReasons.push(`ligne ${l.index + 1} « ${l.request.raw} » : produit non identifié`);
    else if (!l.qtyPacks) clarificationReasons.push(`ligne ${l.index + 1} « ${l.request.raw} » : quantité manquante`);
  }
  const unresolved = p.lines.length === 0 || p.lines.some((l) => !l.chosen || !l.qtyPacks);
  if (p.lines.length === 0) clarificationReasons.push("aucun article identifiable dans la demande");
  // questions about attributes the catalog already settles (single option) are not blocking
  if (unresolved) clarificationReasons.push(...extraction.missingInfo);
  if (extraction.wantsCallback) clarificationReasons.push("le client demande à être rappelé");
  const lowConfidence = p.lines.some((l) => l.matchConfidence < 0.6);
  const optionalQuestions = unresolved ? [] : extraction.missingInfo;
  return {
    needsManager: managerReasons.length > 0, managerReasons,
    needsClarification: clarificationReasons.length > 0, clarificationReasons: [...new Set(clarificationReasons)],
    lowConfidence, belowFloor, competitorAlignment: !!extraction.competitor?.discountPct, optionalQuestions,
  };
}
