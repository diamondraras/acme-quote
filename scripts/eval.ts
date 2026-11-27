/**
 * Honest measurement on the 10 real requests (+3 paraphrases for the semantic cache).
 *   Pass 1  : cold cache — every request runs the full graph; each quote is then approved (rep, then Marc
 *             if required) exactly like a human would, which validates the extraction into the cache.
 *   Pass 2  : identical requests again — measures L1 hits and LLM calls avoided.
 *   Pass 3  : paraphrased requests — measures L2 semantic hits.
 * Usage: pnpm eval            (LLM used if ANTHROPIC_API_KEY is set)
 *        LLM_DISABLED=1 pnpm eval   (rules-only baseline)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { startRun, resumeRun } from "../src/graph/runner";
import { getGraph } from "../src/graph/graph";
import { sql } from "../src/db/client";
import { env } from "../src/env";
import type { State } from "../src/graph/state";
import { llmAvailable } from "../src/llm/extract";

type GoldLine = { keys: string[] | null; qty?: number | null; unit?: string | null; qtyAccept?: (number | null)[] };
type Gold = { client: string | null; clarify: boolean; manager?: boolean; competitor: boolean; supplier?: string; validity: number; lines: GoldLine[] };
const gold: Record<string, Gold> = JSON.parse(readFileSync("eval/gold.json", "utf8"));
const requests: { id: string; channel: string; sender: string; receivedAt: string; text: string; attachment: string | null }[] = JSON.parse(readFileSync("eval/requests.json", "utf8"));
const holdout: { requests: typeof requests; gold: Record<string, Gold> } = JSON.parse(readFileSync("eval/holdout.json", "utf8"));
const holdout2: { requests: typeof requests; gold: Record<string, Gold> } = JSON.parse(readFileSync("eval/holdout2.json", "utf8"));
const paraphrases: { id: string; goldOf: string; sender: string; channel: string; text: string; qtyOverride?: number[] }[] = JSON.parse(readFileSync("eval/paraphrases.json", "utf8"));

interface Score {
  id: string; pass: number; ms: number; llmCalls: number; tokens: number; cache: string; source: string;
  clientOk: boolean; goldLines: number; matched: number; predicted: number; correctPredicted: number;
  qtyOk: number; qtyTotal: number; clarifyOk: boolean; managerOk: boolean | null; competitorOk: boolean; validityOk: boolean;
  supplierOk: boolean | null; vagueOk: number; vagueTotal: number; failures: string[]; totalHt: number | null; margin: number | null;
}

async function state(runId: string): Promise<State> {
  const g = await getGraph();
  return (await g.getState({ configurable: { thread_id: runId } })).values as State;
}

function score(id: string, pass: number, g: Gold, st: State, ms: number, qtyOverride?: number[]): Score {
  const lines = st.priced?.lines ?? [];
  const failures: string[] = [];
  const clientOk = (st.client?.id ?? null) === g.client;
  if (!clientOk) failures.push(`client attendu ${g.client}, obtenu ${st.client?.id ?? "aucun"}`);
  const keyed = g.lines.filter((l) => l.keys);
  const used = new Set<number>();
  let matched = 0, qtyOk = 0, qtyTotal = 0;
  keyed.forEach((gl, gi) => {
    const idx = lines.findIndex((l, i) => !used.has(i) && l.equivalenceKey && gl.keys!.includes(l.equivalenceKey));
    if (idx < 0) { failures.push(`ligne attendue ${gl.keys![0]} non trouvée`); return; }
    used.add(idx); matched++;
    const expQty = qtyOverride?.[gi] ?? gl.qty;
    if (expQty !== undefined) {
      qtyTotal++;
      const got = lines[idx].request;
      const unitOk = !gl.unit || gl.unit === "any" || got.qtyUnit === gl.unit || (gl.unit === "pack" && got.qtyUnit === "unknown");
      const accepted = gl.qtyAccept ?? [expQty ?? null];
      if (accepted.includes(got.qty ?? null) && (expQty === null || unitOk)) qtyOk++;
      else failures.push(`qté ${gl.keys![0]} : attendu ${expQty} ${gl.unit ?? ""}, obtenu ${got.qty} ${got.qtyUnit}`);
    }
  });
  const predicted = lines.filter((l) => l.equivalenceKey).length;
  const allKeys = new Set(keyed.flatMap((l) => l.keys!));
  const correctPredicted = lines.filter((l) => l.equivalenceKey && allKeys.has(l.equivalenceKey)).length;
  if (predicted > correctPredicted) failures.push(`${predicted - correctPredicted} ligne(s) rapprochée(s) à tort : ${lines.filter((l) => l.equivalenceKey && !allKeys.has(l.equivalenceKey)).map((l) => l.equivalenceKey).join(", ")}`);
  // vague lines must NOT be confidently matched
  const vague = g.lines.filter((l) => !l.keys).length;
  // a vague request is handled correctly if nothing vague gets priced: no line at all, or unpriced lines
  const vagueOk = lines.length === 0 ? vague : Math.min(vague, lines.filter((l) => !l.chosen).length);
  if (vagueOk < vague) failures.push(`${vague - vagueOk} ligne(s) vague(s) chiffrée(s) sans clarification`);
  const clarifyOk = (st.flags?.needsClarification ?? false) === g.clarify;
  if (!clarifyOk) failures.push(`clarification attendue=${g.clarify}, obtenue=${st.flags?.needsClarification} (${st.flags?.clarificationReasons.join(" ; ")})`);
  const managerOk = g.manager === undefined ? null : (st.flags?.needsManager ?? false) === g.manager;
  if (managerOk === false) failures.push(`validation Marc attendue=${g.manager}`);
  const competitorOk = (st.flags?.competitorAlignment ?? false) === g.competitor;
  if (!competitorOk) failures.push(`concurrent attendu=${g.competitor}`);
  const validityOk = st.draft?.validityDays === g.validity;
  if (!validityOk) failures.push(`validité attendue ${g.validity} j, obtenue ${st.draft?.validityDays}`);
  const supplierOk = g.supplier ? lines.some((l) => l.chosen?.supplier === g.supplier) : null;
  if (supplierOk === false) failures.push(`fournisseur attendu ${g.supplier} (marque imposée)`);
  return {
    id, pass, ms, llmCalls: st.llm?.calls ?? 0, tokens: (st.llm?.inputTokens ?? 0) + (st.llm?.outputTokens ?? 0), cache: st.cache?.level ?? "none", source: st.extractionSource,
    clientOk, goldLines: keyed.length, matched, predicted, correctPredicted, qtyOk, qtyTotal, clarifyOk, managerOk, competitorOk, validityOk, supplierOk,
    vagueOk, vagueTotal: vague, failures, totalHt: st.priced?.totalHt ?? null, margin: st.priced?.margin ?? null,
  };
}

async function runOne(id: string, input: { channel: string; sender: string; text: string; attachment: string | null; receivedAt: string }, approve: boolean) {
  const t0 = Date.now();
  const s = await startRun({ input: { ...input, externalId: id, repHint: input.channel } });
  const ms = Date.now() - t0;
  const st = await state(s.runId);
  if (approve && s.status === "awaiting_review") {
    const after = await resumeRun(s.runId, { action: "approve", role: "rep", by: "eval" }, { notifyN8n: false });
    if (after.status === "awaiting_manager") await resumeRun(s.runId, { action: "approve", role: "manager", by: "eval-marc" }, { notifyN8n: false });
  }
  return { st, ms, status: s.status, error: s.error };
}

const pctf = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(0)} %` : "—");

async function main() {
  const mode = llmAvailable() ? `règles + LLM (${env.modelFast})` : "règles seules (LLM désactivé / pas de clé)";
  console.log(`mode : ${mode}`);
  // clean slate for the tenant's runtime data (catalog/history untouched)
  await sql`delete from run_steps where run_id in (select id from runs where tenant_id = 'acme')`;
  await sql`delete from quotes where tenant_id = 'acme'`; await sql`delete from runs where tenant_id = 'acme'`;
  await sql`delete from extraction_cache where tenant_id = 'acme'`; await sql`delete from line_cache where tenant_id = 'acme'`;

  // warm the embedding model so latency numbers reflect steady state
  await runOne("WARMUP", { channel: "test", sender: "x", text: "10 boîtes vis M6x20 inox", attachment: null, receivedAt: new Date().toISOString() }, false);
  await sql`delete from extraction_cache where tenant_id = 'acme'`;

  const scores: Score[] = [];
  for (const pass of [1, 2]) {
    for (const r of requests) {
      const input = { channel: r.channel, sender: r.sender, text: r.text, attachment: r.attachment, receivedAt: new Date(r.receivedAt.replace(" ", "T")).toISOString() };
      const { st, ms, error } = await runOne(r.id, input, pass === 1);
      const sc = score(r.id, pass, gold[r.id], st, ms);
      if (error) sc.failures.push(`ERREUR ${error}`);
      scores.push(sc);
      console.log(`pass ${pass} ${r.id} ${ms}ms cache=${sc.cache} llm=${sc.llmCalls} lignes ${sc.matched}/${sc.goldLines} ${sc.failures.length ? "✗ " + sc.failures.join(" | ") : "✓"}`);
    }
  }
  for (const p of paraphrases) {
    const base = requests.find((r) => r.id === p.goldOf)!;
    const input = { channel: p.channel, sender: p.sender, text: p.text, attachment: base.attachment, receivedAt: new Date(base.receivedAt.replace(" ", "T")).toISOString() };
    const { st, ms } = await runOne(p.id, input, false);
    const sc = score(p.id, 3, gold[p.goldOf], st, ms, p.qtyOverride);
    scores.push(sc);
    console.log(`pass 3 ${p.id} ${ms}ms cache=${sc.cache} llm=${sc.llmCalls} lignes ${sc.matched}/${sc.goldLines} ${sc.failures.length ? "✗ " + sc.failures.join(" | ") : "✓"}`);
  }

  // pass 4: hold-out set never used to tune the parser
  for (const r of holdout.requests) {
    const input = { channel: r.channel, sender: r.sender, text: r.text, attachment: r.attachment, receivedAt: new Date(r.receivedAt.replace(" ", "T")).toISOString() };
    const { st, ms, error } = await runOne(r.id, input, false);
    const sc = score(r.id, 4, holdout.gold[r.id], st, ms);
    if (error) sc.failures.push(`ERREUR ${error}`);
    scores.push(sc);
    console.log(`pass 4 ${r.id} ${ms}ms cache=${sc.cache} llm=${sc.llmCalls} lignes ${sc.matched}/${sc.goldLines} ${sc.failures.length ? "✗ " + sc.failures.join(" | ") : "✓"}`);
  }

  // pass 5: second hold-out, written after the fixes driven by the first one
  for (const r of holdout2.requests) {
    const input = { channel: r.channel, sender: r.sender, text: r.text, attachment: r.attachment, receivedAt: new Date(r.receivedAt.replace(" ", "T")).toISOString() };
    const { st, ms, error } = await runOne(r.id, input, false);
    const sc = score(r.id, 5, holdout2.gold[r.id], st, ms);
    if (error) sc.failures.push(`ERREUR ${error}`);
    scores.push(sc);
    console.log(`pass 5 ${r.id} ${ms}ms cache=${sc.cache} llm=${sc.llmCalls} lignes ${sc.matched}/${sc.goldLines} ${sc.failures.length ? "✗ " + sc.failures.join(" | ") : "✓"}`);
  }

  // ---------- report
  const p1 = scores.filter((s) => s.pass === 1);
  const agg = (xs: Score[]) => ({
    n: xs.length,
    clientOk: xs.filter((s) => s.clientOk).length,
    recall: [xs.reduce((a, s) => a + s.matched, 0), xs.reduce((a, s) => a + s.goldLines, 0)] as const,
    precision: [xs.reduce((a, s) => a + s.correctPredicted, 0), xs.reduce((a, s) => a + s.predicted, 0)] as const,
    qty: [xs.reduce((a, s) => a + s.qtyOk, 0), xs.reduce((a, s) => a + s.qtyTotal, 0)] as const,
    vague: [xs.reduce((a, s) => a + s.vagueOk, 0), xs.reduce((a, s) => a + s.vagueTotal, 0)] as const,
    clarify: xs.filter((s) => s.clarifyOk).length, competitor: xs.filter((s) => s.competitorOk).length, validity: xs.filter((s) => s.validityOk).length,
    perfect: xs.filter((s) => !s.failures.length).length,
    llm: xs.reduce((a, s) => a + s.llmCalls, 0), tokens: xs.reduce((a, s) => a + s.tokens, 0),
    cache: xs.filter((s) => s.cache !== "none").length,
    msMed: [...xs.map((s) => s.ms)].sort((a, b) => a - b)[Math.floor(xs.length / 2)], msMax: Math.max(...xs.map((s) => s.ms)),
  });
  const a1 = agg(p1), a2 = agg(scores.filter((s) => s.pass === 2)), a3 = agg(scores.filter((s) => s.pass === 3));
  const p4 = scores.filter((s) => s.pass === 4); const a4 = agg(p4);
  const p5 = scores.filter((s) => s.pass === 5); const a5 = agg(p5);
  const table = (a: ReturnType<typeof agg>) => [
    `| Indicateur | Résultat |`, `|---|---|`,
    `| Demandes entièrement correctes (tous critères) | ${a.perfect}/${a.n} |`,
    `| Client identifié | ${a.clientOk}/${a.n} |`,
    `| Rappel lignes (lignes attendues retrouvées) | ${a.recall[0]}/${a.recall[1]} (${pctf(...a.recall)}) |`,
    `| Précision lignes (rapprochements proposés corrects) | ${a.precision[0]}/${a.precision[1]} (${pctf(...a.precision)}) |`,
    `| Quantité/unité correctement lues | ${a.qty[0]}/${a.qty[1]} (${pctf(...a.qty)}) |`,
    `| Lignes vagues correctement NON chiffrées (renvoyées en clarification) | ${a.vague[0]}/${a.vague[1]} |`,
    `| Besoin de clarification correctement détecté | ${a.clarify}/${a.n} |`,
    `| Demande d'alignement concurrent détectée | ${a.competitor}/${a.n} |`,
    `| Validité (30 j / 60 j collectivités) | ${a.validity}/${a.n} |`,
    `| Appels LLM | ${a.llm} pour ${a.n} demandes (${a.tokens} tokens) |`,
    `| Latence pipeline (médiane / max) | ${a.msMed} ms / ${a.msMax} ms |`];
  const detail = (xs: Score[]) => [`| Demande | Source extraction | LLM | Lignes | Qté | Total HT | Marge | Écarts |`, `|---|---|---|---|---|---|---|---|`,
    ...xs.map((s) => `| ${s.id} | ${s.source} | ${s.llmCalls} | ${s.matched}/${s.goldLines}${s.vagueTotal ? ` (+${s.vagueOk}/${s.vagueTotal} vagues)` : ""} | ${s.qtyOk}/${s.qtyTotal} | ${s.totalHt?.toFixed(2) ?? "—"} | ${s.margin != null ? (s.margin * 100).toFixed(1) + " %" : "—"} | ${s.failures.join(" ; ") || "✓"} |`)];
  const md = [
    `# Mesure sur les 10 demandes — ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
    ``, `Mode : **${mode}**. Vérité terrain : \`eval/gold.json\` (écrite à la main depuis le catalogue). Script : \`pnpm eval\`.`,
    ``, `> ⚠ Le parseur à règles a été mis au point sur ces 10 demandes : la passe 1 mesure la **couverture**, pas la généralisation. La généralisation est mesurée sur le **jeu de contrôle** (passe 4), écrit avant exécution et jamais utilisé pour ajuster le code.`,
    ``, `## Passe 5 — 2e jeu de contrôle (6 demandes, écrit après les corrections du 1er, jamais utilisé pour ajuster)`, ``, ...table(a5), ``, ...detail(p5),
    ``, `## Passe 4 — 1er jeu de contrôle (10 demandes inédites ; ⚠ a servi à corriger le pipeline une fois, voir journal)`, ``, ...table(a4), ``, ...detail(p4),
    ``, `## Passe 1 — les 10 demandes du sujet, cache vide`, ``,
    `| Indicateur | Résultat |`, `|---|---|`,
    `| Demandes entièrement correctes (tous critères) | ${a1.perfect}/${a1.n} |`,
    `| Client identifié | ${a1.clientOk}/${a1.n} |`,
    `| Rappel lignes (lignes attendues retrouvées) | ${a1.recall[0]}/${a1.recall[1]} (${pctf(...a1.recall)}) |`,
    `| Précision lignes (rapprochements proposés corrects) | ${a1.precision[0]}/${a1.precision[1]} (${pctf(...a1.precision)}) |`,
    `| Quantité/unité correctement lues | ${a1.qty[0]}/${a1.qty[1]} (${pctf(...a1.qty)}) |`,
    `| Lignes vagues correctement NON chiffrées (renvoyées en clarification) | ${a1.vague[0]}/${a1.vague[1]} |`,
    `| Besoin de clarification correctement détecté | ${a1.clarify}/${a1.n} |`,
    `| Demande d'alignement concurrent détectée | ${a1.competitor}/${a1.n} |`,
    `| Validité (30 j / 60 j collectivités) | ${a1.validity}/${a1.n} |`,
    `| Appels LLM | ${a1.llm} pour ${a1.n} demandes (${a1.tokens} tokens) |`,
    `| Latence pipeline (médiane / max) | ${a1.msMed} ms / ${a1.msMax} ms |`,
    ``, `## Passe 2 — mêmes demandes après validation humaine`, ``,
    `Servies par le cache : ${a2.cache}/${a2.n} · appels LLM : ${a2.llm} · latence médiane ${a2.msMed} ms · demandes correctes ${a2.perfect}/${a2.n}`,
    ``, `## Passe 3 — reformulations (cache sémantique L2)`, ``,
    `Servies par le cache : ${a3.cache}/${a3.n} · appels LLM : ${a3.llm} · demandes correctes ${a3.perfect}/${a3.n}`,
    ...scores.filter((s) => s.pass === 3).map((s) => `- ${s.id} : cache **${s.cache}**, source « ${s.source} »${s.failures.length ? ` — ✗ ${s.failures.join(" ; ")}` : " — ✓"}`),
    ``, `## Détail passe 1`, ``,
    `| Demande | Source extraction | LLM | Lignes | Qté | Total HT | Marge | Écarts |`, `|---|---|---|---|---|---|---|---|`,
    ...p1.map((s) => `| ${s.id} | ${s.source} | ${s.llmCalls} | ${s.matched}/${s.goldLines}${s.vagueTotal ? ` (+${s.vagueOk}/${s.vagueTotal} vagues)` : ""} | ${s.qtyOk}/${s.qtyTotal} | ${s.totalHt?.toFixed(2) ?? "—"} | ${s.margin != null ? (s.margin * 100).toFixed(1) + " %" : "—"} | ${s.failures.join(" ; ") || "✓"} |`),
  ].join("\n");
  writeFileSync("docs/eval-report.md", md + "\n");
  writeFileSync("eval/report.json", JSON.stringify({ mode, scores }, null, 2));
  console.log("\n" + md);
  await sql.end();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
