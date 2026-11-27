/**
 * LangGraph nodes. Each node is a pure-ish function (state) -> partial update; `traced()` (see trace.ts)
 * records its input/output for the human-validation UI. Only `extract_llm` calls an LLM.
 */
import { interrupt } from "@langchain/langgraph";
import type { State, Update, Draft } from "./state";
import type { Decision, ExtractedLine, ResolvedLine } from "../types";
import { loadClients, loadHistory, loadReps, loadRules } from "../data";
import { norm, pct, round2 } from "../lib/normalize";
import * as cache from "../cache";
import { parseRules, lineConfidence, postProcess } from "../parse/rules";
import { extractWithLlm, llmAvailable } from "../llm/extract";
import { searchCatalog, itemsByKey, itemBySap } from "../catalog/search";
import { chooseSupplier } from "../catalog/supplier";
import { priceLines, policyFlags } from "../pricing/engine";
import { sql } from "../db/client";

export type NodeMeta = { status?: "ok" | "skipped" | "cache" | "llm" | "interrupted"; note?: string; tokens?: number };
export type NodeResult = Update & { __meta?: NodeMeta };

const RULES_CONFIDENCE_THRESHOLD = 0.9;
const MATCH_CHOOSE_THRESHOLD = 0.5;

// ---------------------------------------------------------------- 1. ingest_normalize
export async function ingestNormalize(s: State): Promise<NodeResult> {
  const clients = await loadClients(s.tenantId);
  const reps = await loadReps(s.tenantId);
  const hay = norm(`${s.input.sender ?? ""} ${s.input.text}`);
  const senderN = norm(s.input.sender ?? "");
  let best: { c: (typeof clients)[number]; score: number; why: string } | null = null;
  for (const c of clients) {
    for (const alias of [c.name, ...c.aliases]) {
      const a = norm(alias).replace(/\((fictif|fictive)\)/g, "").trim();
      if (!a) continue;
      const tokens = a.split(" ").filter((t) => t.length > 2);
      const inSender = tokens.filter((t) => senderN.includes(t)).length / tokens.length;
      const inText = tokens.filter((t) => hay.includes(t)).length / tokens.length;
      const score = Math.max(inSender, inText * 0.9);
      if (score > (best?.score ?? 0)) best = { c, score, why: `« ${alias} » trouvé dans ${inSender >= inText ? "l'expéditeur" : "le message"} (${Math.round(score * 100)} %)` };
    }
  }
  const client = best && best.score >= 0.75 ? best.c : null;
  const repCode = s.input.repHint?.match(/COM-\d+|DIR/)?.[0]
    ?? reps.find((r) => s.input.repHint && (r.email === s.input.repHint || r.phone?.replace(/\s/g, "") === s.input.repHint.replace(/\s/g, "")))?.code
    ?? client?.repCode ?? "COM-04";
  const rep = reps.find((r) => r.code === repCode) ?? null;
  const notes = client ? [] : ["client non identifié : traité comme nouveau client (pas d'historique, marge cible par défaut)"];
  return {
    client, rep, clientMatch: best ? { score: best.score, why: best.why } : null, notes,
    __meta: { note: client ? `client ${client.id} ${client.name} — commercial ${rep?.name}` : `nouveau client — commercial ${rep?.name}` },
  };
}

// ---------------------------------------------------------------- 2. cache_lookup
export async function cacheLookup(s: State): Promise<NodeResult> {
  const r = await cache.lookup(s.tenantId, s.client?.id ?? null, s.input.text, s.input.attachment);
  const info = { level: (r.hit?.level ?? "none") as "L1" | "L2" | "L2-partial" | "none", similarity: r.hit?.similarity ?? 0, hash: r.hash, normalized: r.normalized, cachedText: r.hit?.cachedText };
  if (r.hit && r.hit.level !== "L2-partial") {
    return { cache: info, extraction: r.hit.extraction, extractionSource: `cache ${r.hit.level}`,
      __meta: { status: "cache", note: `${r.hit.level} hit (similarité ${r.hit.similarity.toFixed(3)}) : extraction réutilisée, aucun appel LLM` } };
  }
  if (r.hit) return { cache: info, extraction: r.hit.extraction, __meta: { status: "cache", note: `L2 partiel (similarité ${r.hit.similarity.toFixed(3)}, quantités différentes) : produits réutilisés, quantités relues par le parseur` } };
  return { cache: info, __meta: { note: "aucune demande similaire validée en cache" } };
}

// ---------------------------------------------------------------- 3. parse_rules
export async function parseRulesNode(s: State): Promise<NodeResult> {
  const p = parseRules(s.input.text, s.input.attachment, new Date(s.input.receivedAt));
  // L2-partial: keep the products from the validated cached extraction, take the new quantities
  if (s.cache?.level === "L2-partial" && s.extraction && s.extraction.lines.length === p.extraction.lines.length) {
    const merged = { ...s.extraction, lines: s.extraction.lines.map((l, i) => ({ ...l, qty: p.extraction.lines[i].qty, qtyUnit: p.extraction.lines[i].qtyUnit, raw: p.extraction.lines[i].raw })),
      deadlineHours: p.extraction.deadlineHours, urgent: p.extraction.urgent };
    return { extraction: merged, extractionSource: "cache L2-partiel + règles", ruleConfidence: 1, notes: p.notes, __meta: { status: "cache", note: "produits du cache, quantités du parseur" } };
  }
  // attributes missing only because the client refers to a past order are resolved by resolve_history, not by the LLM
  const historyResolvable = p.extraction.historyRef !== "none" && !p.coverageIssues.length && p.extraction.lines.every((l) => l.subfamily && l.qty);
  const ruleConfidence = historyResolvable ? Math.max(p.confidence, RULES_CONFIDENCE_THRESHOLD) : p.confidence;
  if (historyResolvable && p.confidence < RULES_CONFIDENCE_THRESHOLD) p.notes.push("attributs manquants attendus de l'historique client : pas d'appel LLM");
  return { extraction: p.extraction, extractionSource: "règles", ruleConfidence, notes: p.notes,
    __meta: { note: `confiance parseur ${p.confidence.toFixed(2)} (${p.extraction.lines.length} ligne(s)) — seuil LLM ${RULES_CONFIDENCE_THRESHOLD}${p.coverageIssues.length ? ` — couverture incomplète : ${p.coverageIssues.join(" ; ")}` : ""}` } };
}

export function afterParse(s: State): "extract_llm" | "route" {
  if (s.extractionSource.startsWith("cache")) return "route";
  if (s.ruleConfidence >= RULES_CONFIDENCE_THRESHOLD) return "route";
  return llmAvailable() ? "extract_llm" : "route";
}

// ---------------------------------------------------------------- 4. extract_llm
export async function extractLlm(s: State): Promise<NodeResult> {
  const c = s.client;
  const history = c ? (await loadHistory(s.tenantId)).filter((h) => h.clientId === c.id).slice(0, 8) : [];
  const ctx = c
    ? `${c.name} (${c.segment}) ; notes : ${c.notes ?? "—"} ; derniers articles devisés : ${history.map((h) => h.label).join(" | ") || "aucun"}`
    : "client inconnu / nouveau";
  const r = await extractWithLlm({ text: s.input.text, attachment: s.input.attachment, receivedAt: s.input.receivedAt, clientContext: ctx, ruleDraft: s.extraction! });
  for (const c of r.calls) {
    await sql`insert into llm_calls (tenant_id, run_id, node, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, ms)
      values (${s.tenantId}, ${s.runId}, 'extract_llm', ${c.model}, ${c.inputTokens}, ${c.outputTokens}, ${c.cacheReadTokens}, ${c.cacheWriteTokens}, ${c.costUsd}, ${c.ms})`;
  }
  const pp = postProcess(r.extraction.lines);
  const lines = pp.lines.map((l) => ({ ...l, confidence: Math.min(l.confidence, Math.max(lineConfidence(l), 0.3)) }));
  return {
    extraction: { ...r.extraction, lines }, extractionSource: `LLM ${r.model}`,
    notes: pp.notes.filter((n) => !(n.startsWith("tiges") && s.notes.some((x) => x.startsWith("tiges")))),
    llm: { calls: s.llm.calls + r.calls.length, model: r.model, inputTokens: s.llm.inputTokens + r.inputTokens, outputTokens: s.llm.outputTokens + r.outputTokens, costUsd: (s.llm.costUsd ?? 0) + r.costUsd },
    __meta: { status: "llm", tokens: r.inputTokens + r.outputTokens, note: `${r.model} : ${r.inputTokens} tokens entrée (${r.cacheReadTokens} depuis le cache de prompt), ${r.outputTokens} sortie, coût ${r.costUsd.toFixed(5)} $` },
  };
}

export function routeHistory(s: State): "resolve_history" | "catalog_rag" {
  const ref = s.extraction?.historyRef ?? "none";
  if (!s.client) return "catalog_rag";
  if (ref === "same_as_last" || ref === "same_price") return "resolve_history";
  if (ref === "same_but_variant" && !s.input.attachment) return "resolve_history";
  return "catalog_rag";
}

// ---------------------------------------------------------------- 5. resolve_history
const NEEDS_DIA = ["Vis métaux", "Écrous", "Rondelles", "Tiges filetées", "Vis bardage autoforeuses", "Vis bois", "Chevilles nylon", "Forets métal", "Forets béton"];

export async function resolveHistory(s: State): Promise<NodeResult> {
  const hist = (await loadHistory(s.tenantId)).filter((h) => h.clientId === s.client!.id);
  const hints: State["historyHints"] = {};
  const notes: string[] = [];
  s.extraction!.lines.forEach((l, i) => {
    const under = !l.subfamily || (NEEDS_DIA.includes(l.subfamily) && l.diameter == null);
    if (!under) return;
    const cands = hist.filter((h) => h.subfamily === l.subfamily && h.equivalenceKey);
    if (!cands.length) { notes.push(`« ${l.raw} » : rien de comparable dans l'historique du client`); return; }
    const h = cands[0]; // most recent
    const distinct = new Set(cands.map((c) => c.equivalenceKey));
    hints[i] = { equivalenceKey: h.equivalenceKey!, sapRef: h.sapRef, quoteNo: h.quoteNo, date: h.date.toISOString().slice(0, 10), supplier: h.supplier };
    notes.push(`« ${l.raw} » résolu via l'historique : ${h.label} (${h.quoteNo} du ${hints[i].date})${distinct.size > 1 ? ` — ${distinct.size} produits différents dans l'historique, le plus récent est retenu` : ` — acheté ${cands.length} fois`}`);
  });
  if (!s.extraction!.lines.length && hist.length) {
    const recent = [...new Map(hist.map((h) => [h.quoteNo, h])).values()].slice(0, 3);
    notes.push(`le client fait référence à une commande passée sans préciser laquelle — derniers devis : ${recent.map((h) => `${h.quoteNo} (${h.date.toISOString().slice(0, 10)}) ${h.label} ×${h.qtyPacks}`).join(" ; ")}`);
  }
  if (s.extraction!.historyRef === "same_price") notes.push("« même tarif » : le prix sera repris des devis précédents du client quand le produit y figure");
  return { historyHints: hints, notes, __meta: { note: `${Object.keys(hints).length} ligne(s) complétée(s) par l'historique (${hist.length} devis du client)` } };
}

// ---------------------------------------------------------------- 6. catalog_rag
export async function catalogRag(s: State): Promise<NodeResult> {
  const history = s.client ? (await loadHistory(s.tenantId)).filter((h) => h.clientId === s.client!.id) : [];
  const lines: ResolvedLine[] = [];
  let i = 0;
  for (const l of s.extraction!.lines) {
    const hint = s.historyHints[i];
    let key: string | null = null; let conf = 0; let why: string[] = []; let alts: ResolvedLine["alternatives"] = [];
    if (hint) {
      key = hint.equivalenceKey; conf = 0.9; why = [`produit repris de l'historique (${hint.quoteNo}, ${hint.date})`];
    } else {
      const res = await searchCatalog(s.tenantId, l, await cache.lineLookup(s.tenantId, l));
      why = res.why; conf = res.confidence;
      alts = res.groups.slice(0, 4).map((g) => ({ sapRef: g.items[0].sapRef, label: g.label, supplier: g.items.map((x) => x.supplier).join("/"), score: round2(g.score) }));
      if (res.groups.length && conf >= MATCH_CHOOSE_THRESHOLD) key = res.groups[0].equivalenceKey;
      else if (res.groups.length) why.push(`trop ambigu pour choisir (confiance ${conf.toFixed(2)}) : alternatives proposées au commercial`);
    }
    const past = key ? history.filter((h) => h.equivalenceKey === key) : [];
    const won = past.find((h) => h.status === "Gagné") ?? past[0];
    lines.push({
      index: i, request: l, equivalenceKey: key, matchConfidence: round2(Math.min(conf, l.confidence > 0 ? Math.max(l.confidence, conf * 0.9) : conf)),
      matchWhy: why, alternatives: alts, chosen: null, qtyPacks: null, qtyPieces: null, qtyNote: null, availability: null,
      historyPrice: won ? { unitSale: won.unitSale, margin: won.margin, quoteNo: won.quoteNo, date: won.date.toISOString().slice(0, 10) } : null,
    });
    i++;
  }
  const matched = lines.filter((l) => l.equivalenceKey).length;
  const notes: string[] = [];
  if (s.extraction!.historyRef === "same_price") for (const l of lines) if (l.equivalenceKey && !l.historyPrice)
    notes.push(`« même tarif » invérifiable pour « ${l.request.raw} » : aucun devis antérieur de ce produit pour ce client — prix calculé selon la politique, à confirmer`);
  return { lines, notes, __meta: { note: `${matched}/${lines.length} ligne(s) rapprochée(s) du catalogue` } };
}

// ---------------------------------------------------------------- 7. select_supplier
export async function selectSupplier(s: State): Promise<NodeResult> {
  const history = s.client ? (await loadHistory(s.tenantId)).filter((h) => h.clientId === s.client!.id) : [];
  const brandLocked = s.client?.traits.includes("brand_locked");
  const out: ResolvedLine[] = [];
  for (const l of s.lines) {
    if (!l.equivalenceKey) { out.push(l); continue; }
    const items = await itemsByKey(s.tenantId, l.equivalenceKey);
    const sameGroup = history.find((h) => h.equivalenceKey === l.equivalenceKey);
    const sameFamily = history.find((h) => h.subfamily === items[0]?.subfamily);
    const lockedSupplier = brandLocked ? (sameGroup?.supplier ?? sameFamily?.supplier ?? null) : null;
    const noQty = !l.request.qty;
    const choice = chooseSupplier({ items, line: noQty ? { ...l.request, qty: 1, qtyUnit: "pack" } : l.request, brandLockedSupplier: lockedSupplier, referencePackSize: sameGroup?.packSize ?? null, deadlineHours: s.extraction?.deadlineHours });
    if (choice && noQty) { out.push({ ...l, chosen: choice.chosen, qtyPacks: null, qtyPieces: null, qtyNote: "quantité non précisée par le client", availability: choice.availability }); continue; }
    if (!choice) { out.push({ ...l, chosen: null, qtyNote: "quantité manquante", alternatives: l.alternatives.length ? l.alternatives : items.map((x) => ({ sapRef: x.sapRef, label: x.label, supplier: x.supplier, score: 1 })) }); continue; }
    out.push({ ...l, chosen: choice.chosen, qtyPacks: choice.qtyPacks, qtyPieces: choice.qtyPieces, qtyNote: choice.qtyNote, availability: choice.availability });
  }
  return { lines: out, __meta: { note: out.filter((l) => l.chosen).map((l) => `${l.chosen!.sapRef} ${l.chosen!.supplier} ×${l.qtyPacks ?? "quantité à préciser"}`).join(" ; ") || "aucune ligne chiffrable" } };
}

// ---------------------------------------------------------------- 8. pricing
export async function pricing(s: State): Promise<NodeResult> {
  const rules = await loadRules(s.tenantId);
  const history = await loadHistory(s.tenantId);
  const clients = await loadClients(s.tenantId);
  const seg = new Map(clients.map((c) => [c.id, c.segment]));
  let lines = s.lines;
  const d = s.decision?.action === "modify" ? s.decision : null;
  if (d) {
    lines = await Promise.all(lines.map(async (l) => {
      let x = { ...l };
      const sap = d.sapRefOverrides?.[l.index];
      if (sap && sap !== l.chosen?.sapRef) {
        const it = await itemBySap(s.tenantId, sap);
        if (it) x = { ...x, chosen: { ...it, choiceWhy: ["article choisi par le commercial"] }, equivalenceKey: it.equivalenceKey, matchConfidence: 1, qtyPacks: x.qtyPacks ?? 1 };
      }
      const q = d.qtyOverrides?.[l.index];
      if (q != null) x = { ...x, qtyPacks: q, qtyNote: `quantité corrigée par le commercial : ${q} cond.` };
      return x;
    }));
  }
  const p = priceLines({
    rules, client: s.client ? { id: s.client.id, segment: s.client.segment, traits: s.client.traits } : null,
    lines, extraction: s.extraction!, history, segmentOf: (id) => seg.get(id), marginOverrides: d?.marginOverrides,
  });
  return { lines, priced: p, __meta: { note: `total ${p.totalHt.toFixed(2)} € HT, marge ${pct(p.margin)}${d ? " (après corrections humaines)" : ""}` } };
}

// ---------------------------------------------------------------- 9. policy_route
export async function policyRoute(s: State): Promise<NodeResult> {
  const rules = await loadRules(s.tenantId);
  const flags = policyFlags(rules, s.priced!, s.extraction!);
  if (s.extraction?.competitor?.discountPct) flags.managerReasons.push(`demande d'alignement concurrent (${s.extraction.competitor.name ?? "?"} -${s.extraction.competitor.discountPct} %) : à arbitrer`);
  if (flags.lowConfidence) flags.clarificationReasons.push("au moins une ligne a un rapprochement catalogue incertain : vérifier l'article proposé");
  return { flags: { ...flags, needsManager: flags.managerReasons.length > 0 },
    __meta: { note: [flags.managerReasons.length ? `Marc : ${flags.managerReasons.join(" ; ")}` : "pas de validation dirigeant requise", flags.needsClarification ? `${flags.clarificationReasons.length} point(s) à clarifier` : "rien à clarifier"].join(" | ") } };
}

// ---------------------------------------------------------------- 10. draft_quote (template, no LLM)
export async function draftQuote(s: State): Promise<NodeResult> {
  const rules = await loadRules(s.tenantId);
  const e = s.extraction!; const p = s.priced!; const f = s.flags!;
  const isPublic = s.client?.segment === "Collectivité";
  const validityDays = e.asksValidityDays ?? (isPublic ? rules.validityDaysPublic : rules.validityDays);
  const validUntil = new Date(new Date(s.input.receivedAt).getTime() + validityDays * 86400_000).toISOString().slice(0, 10);
  const priced = p.lines.filter((l) => l.amount > 0);
  const fmt = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tableLines = priced.map((l) => `- ${l.chosen!.label} (réf. ${l.chosen!.sapRef}) : ${l.qtyPacks} × ${l.chosen!.saleUnit}${l.chosen!.packSize > 1 ? ` de ${l.chosen!.packSize}` : ""} à ${fmt(l.unitSale)} € HT = ${fmt(l.amount)} € HT — ${l.availability?.note}`);
  const questions = [
    ...p.lines.filter((l) => !l.chosen || !l.qtyPacks).map((l) => l.alternatives.length
      ? `Pour « ${l.request.raw} », pouvez-vous préciser la référence ? Par exemple : ${l.alternatives.slice(0, 3).map((a) => a.label).join(" / ")}${!l.request.qty ? ", et la quantité souhaitée" : ""}.`
      : `Pour « ${l.request.raw} », pouvez-vous préciser le produit et la quantité ?`),
    // questions the catalog already settles stay internal (optionalQuestions), only blocking ones go to the client
    ...(f.optionalQuestions?.length ? [] : e.missingInfo).map((m) => `Précision demandée : ${m.replace(/[.?]$/, "")}`),
  ];
  const answers: string[] = [];
  if (e.questionsFromClient.some((q) => /bon de commande/i.test(q))) answers.push("Un bon de commande (ou ce devis signé avec la mention « bon pour accord ») nous suffit pour lancer la commande.");
  if (e.asksLeadTime) answers.push("Les délais sont indiqués ligne par ligne ci-dessus (jours ouvrés à réception de commande).");
  const greeting = s.client ? `Bonjour,` : `Bonjour et bienvenue chez Acme Quincaillerie,`;
  const clientText = [
    greeting, "",
    priced.length ? `Suite à votre demande${e.customerReference ? ` (réf. ${e.customerReference})` : ""}, voici notre proposition :` : "Merci pour votre demande. Afin de vous faire une offre précise, nous avons besoin de quelques précisions :",
    ...tableLines,
    priced.length ? `\nTotal : ${fmt(p.totalHt)} € HT — offre valable ${validityDays} jours (jusqu'au ${validUntil}).` : "",
    ...(s.notes.filter((n) => /terrasse|recommand/.test(n)).map((n) => `\nConseil : ${n.replace(/^usage extérieur \(terrasse\) : /, "pour un usage extérieur, ")}.`)),
    ...(questions.length ? ["", "Pour compléter l'offre :", ...questions.map((q) => `- ${q}`)] : []),
    ...(answers.length ? ["", ...answers] : []),
    "", "Bien cordialement,", s.rep?.name ?? "L'équipe Acme", "Acme Quincaillerie",
  ].join("\n");
  const repSummary = [
    `Demande ${s.input.externalId ?? ""} — ${s.client ? `${s.client.name} (${s.client.segment}${s.client.notes ? `, ${s.client.notes}` : ""})` : "NOUVEAU CLIENT"} — via ${s.input.channel}`,
    `Extraction : ${s.extractionSource}${s.llm.calls ? ` (${s.llm.calls} appel LLM)` : " (0 appel LLM)"}`,
    `Total ${fmt(p.totalHt)} € HT, marge ${pct(p.margin)}`,
    f.needsManager ? `⚠ Validation de Marc requise : ${f.managerReasons.join(" ; ")}` : "✓ Pas de validation dirigeant requise",
    f.needsClarification ? `? À clarifier : ${f.clarificationReasons.join(" ; ")}` : "",
    ...s.notes.map((n) => `ℹ ${n}`),
    ...p.lines.map((l) => `• L${l.index + 1} « ${l.request.raw} » → ${l.chosen ? `${l.chosen.sapRef} ${l.chosen.label} [${l.chosen.supplier}] ${l.qtyPacks ? `×${l.qtyPacks}, PV ${fmt(l.unitSale)} €, marge ${pct(l.margin)}` : "— QUANTITÉ MANQUANTE"}` : "NON IDENTIFIÉ"} (confiance ${l.matchConfidence})`),
  ].filter(Boolean).join("\n");
  const draft: Draft = { subject: `Devis Acme${e.customerReference ? ` — ${e.customerReference}` : ""}${s.client ? ` — ${s.client.name}` : ""}`, clientText, repSummary, validUntil, validityDays, questions };
  return { draft, __meta: { note: `brouillon ${priced.length} ligne(s) chiffrée(s), ${questions.length} question(s), validité ${validityDays} j` } };
}

// ---------------------------------------------------------------- 11. human_review (HITL — LangGraph interrupt)
export async function humanReview(s: State): Promise<NodeResult> {
  const decision = interrupt({ kind: "rep_review", runId: s.runId, rep: s.rep?.code, totalHt: s.priced?.totalHt, needsManager: s.flags?.needsManager }) as Decision;
  return { decision: { ...decision, role: "rep", at: new Date().toISOString() }, status: decision.action === "reject" ? "rejected" : "running",
    __meta: { note: `décision commercial : ${decision.action}${decision.comment ? ` — ${decision.comment}` : ""}` } };
}

export function afterHumanReview(s: State): "pricing" | "manager_review" | "finalize" {
  if (s.decision?.action === "modify") return "pricing";
  if (s.decision?.action === "approve" && s.flags?.needsManager) return "manager_review";
  return "finalize";
}

// ---------------------------------------------------------------- 12. manager_review (HITL — Marc)
export async function managerReview(s: State): Promise<NodeResult> {
  const decision = interrupt({ kind: "manager_review", runId: s.runId, reasons: s.flags?.managerReasons, totalHt: s.priced?.totalHt }) as Decision;
  return { managerDecision: { ...decision, role: "manager", at: new Date().toISOString() }, __meta: { note: `décision dirigeant : ${decision.action}${decision.comment ? ` — ${decision.comment}` : ""}` } };
}

// ---------------------------------------------------------------- 13. finalize
export async function finalize(s: State): Promise<NodeResult> {
  const rejected = s.decision?.action === "reject" || s.managerDecision?.action === "reject";
  if (rejected) return { status: "rejected", __meta: { note: "devis refusé — rien n'est envoyé" } };
  const p = s.priced!;
  const quoteNo = `DEV-${new Date().getFullYear().toString().slice(2)}-${s.runId.slice(0, 6).toUpperCase()}`;
  const payload = {
    quoteNo, tenant: s.tenantId, clientId: s.client?.id ?? null, clientName: s.client?.name ?? s.input.sender, repCode: s.rep?.code,
    customerReference: s.extraction?.customerReference, validUntil: s.draft?.validUntil, currency: "EUR",
    lines: p.lines.filter((l) => l.amount > 0).map((l) => ({ sapRef: l.chosen!.sapRef, supplier: l.chosen!.supplier, label: l.chosen!.label, qtyPacks: l.qtyPacks, packSize: l.chosen!.packSize, unitPriceHt: l.unitSale, amountHt: l.amount, margin: Math.round(l.margin * 10000) / 10000 })),
    totalHt: p.totalHt, approvedBy: s.managerDecision?.by ?? s.decision?.by ?? null,
  };
  await sql`insert into quotes (tenant_id, run_id, quote_no, client_id, payload, total_ht, margin, valid_until, approved_by)
            values (${s.tenantId}, ${s.runId}, ${quoteNo}, ${s.client?.id ?? null}, ${JSON.stringify(payload)}::jsonb, ${p.totalHt}, ${p.margin}, ${s.draft!.validUntil}, ${payload.approvedBy})`;
  // learning loop: validated extraction -> L1/L2 cache ; validated line mappings -> L3 cache
  if (s.cache) {
    const { embedOne } = await import("../lib/embeddings");
    await cache.store({ tenantId: s.tenantId, clientId: s.client?.id ?? null, hash: s.cache.hash, normalized: s.cache.normalized, embedding: await embedOne(s.cache.normalized, "query"), extraction: s.extraction!, validated: true });
  }
  for (const l of p.lines) if (l.chosen && (l.matchConfidence < 0.95 || s.decision?.sapRefOverrides?.[l.index])) await cache.lineStore(s.tenantId, l.request, l.chosen.equivalenceKey);
  return { status: "approved", __meta: { note: `devis ${quoteNo} enregistré (JSON prêt pour l'intégrateur SAP), caches mis à jour` } };
}

export type { ExtractedLine };
