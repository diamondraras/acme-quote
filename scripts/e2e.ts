/**
 * End-to-end test of the deployed chain: n8n webhook -> LangGraph service -> rep decision -> n8n resumes -> final quote.
 *   N8N_WEBHOOK_URL=https://n8n.valanotech.com/webhook/acme-quote \
 *   SERVICE_URL=https://cadens.valanotech.com SERVICE_API_KEY=... pnpm e2e
 * Scenario A (simple quote) runs to the end. Scenario B (> 5 000 € HT) must stop at Marc's Gmail approval, which needs a human.
 */
const WEBHOOK = process.env.N8N_WEBHOOK_URL ?? "https://n8n.valanotech.com/webhook/acme-quote";
const SVC = (process.env.SERVICE_URL ?? "https://cadens.valanotech.com").replace(/\/$/, "");
const KEY = process.env.SERVICE_API_KEY ?? "";
if (!KEY) { console.error("SERVICE_API_KEY manquant"); process.exit(2); }

const H = { "content-type": "application/json", "x-api-key": KEY };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Run = { id: string; status: string; total_ht: number | null; has_resume_url: boolean; n8n_execution_id: string | null };

async function waitFor<T>(what: string, fn: () => Promise<T | null | undefined>, timeoutMs = 90_000): Promise<T> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { const v = await fn(); if (v) return v; await sleep(2000); }
  throw new Error(`timeout : ${what}`);
}
async function runByExt(ext: string): Promise<Run | null> {
  const r = await fetch(`${SVC}/api/runs?externalId=${encodeURIComponent(ext)}`, { headers: H });
  const rows = (await r.json()) as Run[];
  return rows[0] ?? null;
}
const check = (ok: boolean, label: string) => { console.log(`${ok ? "✓" : "✗"} ${label}`); if (!ok) failures++; };
let failures = 0;

async function scenario(name: string, body: Record<string, string>, expectManager: boolean) {
  const ext = `E2E-${name}-${Date.now()}`;
  console.log(`\n— Scénario ${name} (${ext})`);
  const w = await fetch(WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, externalId: ext }) });
  check(w.ok, `webhook n8n accepté (HTTP ${w.status})`);
  const run = await waitFor("devis créé par le service avec l'URL de reprise n8n", async () => {
    const r = await runByExt(ext); return r && r.status === "awaiting_review" && r.has_resume_url ? r : null;
  });
  check(true, `devis préparé : ${run.total_ht ?? 0} € HT, exécution n8n #${run.n8n_execution_id}`);
  const d = await fetch(`${SVC}/api/runs/${run.id}/decision`, { method: "POST", headers: H, body: JSON.stringify({ action: "approve", by: "test e2e" }) });
  const dj = await d.json() as { status: string };
  check(d.ok && dj.status === (expectManager ? "awaiting_manager" : "approved"), `décision commercial → statut ${dj.status}`);
  if (expectManager) {
    check(true, "arrêt attendu : validation de Marc par email (Gmail send & wait), action humaine");
    return { runId: run.id, exec: run.n8n_execution_id };
  }
  const q = await waitFor("devis final", async () => {
    const r = await fetch(`${SVC}/api/runs/${run.id}/quote`, { headers: H }); const j = await r.json() as { quoteNo?: string; sapPayload?: { lines: unknown[] } };
    return j.quoteNo ? j : null;
  });
  check(!!q.quoteNo && (q.sapPayload?.lines?.length ?? 0) > 0, `devis ${q.quoteNo} enregistré, ${q.sapPayload?.lines.length} ligne(s) au format SAP`);
  return { runId: run.id, exec: run.n8n_execution_id };
}

const a = await scenario("simple", { channel: "SMS — Hery Rakoto (COM-01)", sender: "Charpentes Lambert", text: "Salut, il me faut 4 boîtes de vis autoforeuses 5,5x25 pour vendredi. Merci", repHint: "COM-01" }, false);
const b = await scenario("marc", { channel: "Email contact@acme-quinca.fr", sender: "Bâtir Rhône SAS", text: "Bonjour, merci de chiffrer 60 boîtes de vis tête hexa M8x40 zinguées et 60 boîtes d'écrous M8 zingués.", repHint: "" }, true);
console.log(`\nExécutions n8n à contrôler : #${a.exec} (doit être « success »), #${b.exec} (doit être « waiting » sur la validation de Marc)`);
console.log(failures ? `\n${failures} échec(s)` : "\nTest de bout en bout réussi");
process.exit(failures ? 1 : 0);
export {};
