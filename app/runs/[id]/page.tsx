import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageSquareQuote, UserRound, ListChecks, Mail, Route, AlertTriangle, ShieldCheck, Info, Check, Database, Sparkles, Hourglass, X, Coins } from "lucide-react";
import { getRun } from "@/src/graph/runner";
import { graphMermaid } from "@/src/graph/graph";
import { sql } from "@/src/db/client";
import { STATUS_LABEL, NODE_INFO, ALL_NODES, eur, usd, when } from "@/src/ui";
import type { State } from "@/src/graph/state";
import MermaidGraph from "../../components/MermaidGraph";
import ReviewForm from "../../components/ReviewForm";
import ChannelIcon from "../../components/ChannelIcon";
export const dynamic = "force-dynamic";

const STEP_ICON: Record<string, typeof Check> = { ok: Check, cache: Database, llm: Sparkles, interrupted: Hourglass, error: X, skipped: Check };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await getRun((await params).id);
  if (!data) notFound();
  const { run, steps } = data;
  const st = (run.result ?? {}) as Partial<State>;
  const calls = await sql`select model, input_tokens, output_tokens, cache_read_tokens, cost_usd, ms, created_at from llm_calls where run_id = ${run.id} order by id`;
  const mermaid = await graphMermaid();
  const statuses: Record<string, string> = {};
  for (const s of steps) statuses[s.node] = s.status;
  const role = run.status === "awaiting_review" ? "rep" : run.status === "awaiting_manager" ? "manager" : null;
  const visited = new Set(steps.map((s) => s.node));
  const skipped = ALL_NODES.filter((n) => !visited.has(n) && !(n === "manager_review" && !st.flags?.needsManager) && !(n === "finalize" && role));
  const totalMs = steps.reduce((a, s) => a + s.ms, 0);
  const client = st.client;
  const costTotal = calls.reduce((a: number, c) => a + Number(c.cost_usd), 0);

  return (
    <div className="enter">
      <Link href="/runs" className="crumb"><ArrowLeft aria-hidden /> Demandes</Link>
      <div className="page-head">
        <div>
          <h1>{client?.name ?? "Nouveau client"}</h1>
          <p className="status" style={{ marginTop: 8 }}>
            <span className={`dot ${run.status}`} />{STATUS_LABEL[run.status] ?? run.status}
            <span className="muted">· reçue le {new Date(run.created_at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}</span>
            {run.external_id && <span className="muted mono">· {run.external_id}</span>}
          </p>
        </div>
      </div>

      {run.error && <div className="notice err"><AlertTriangle aria-hidden /><div><b>Le traitement a échoué</b><div className="text-2">{run.error}</div></div></div>}
      {st.flags?.needsManager && (
        <div className="notice boss"><ShieldCheck aria-hidden /><div><b>Validation de Marc nécessaire</b><ul>{st.flags.managerReasons.map((r, i) => <li key={i}>{r}</li>)}</ul></div></div>
      )}
      {st.flags?.needsClarification && (
        <div className="notice wait"><AlertTriangle aria-hidden /><div><b>À clarifier avec le client</b><ul>{st.flags.clarificationReasons.map((r, i) => <li key={i}>{r}</li>)}</ul></div></div>
      )}

      <div className="grid-2 section" style={{ marginTop: 24 }}>
        <section className="card card-pad">
          <h2><MessageSquareQuote aria-hidden /> Message reçu</h2>
          <p className="quote-msg">{run.raw_text}</p>
          <dl className="meta">
            <dt>Canal</dt><dd style={{ display: "flex", gap: 8, alignItems: "center" }}><ChannelIcon channel={run.channel} /> {run.channel}</dd>
            <dt>Expéditeur</dt><dd>{run.sender || "—"}</dd>
            {st.input?.attachment && <><dt>Pièce jointe</dt><dd>{st.input.attachment}</dd></>}
          </dl>
        </section>

        <section className="card card-pad">
          <h2><UserRound aria-hidden /> Client reconnu</h2>
          {client ? (
            <>
              <p className="client-name"><Link href={`/clients/${client.id}`}>{client.name}</Link></p>
              <div className="chips">
                <span className="chip">{client.segment}</span>
                <span className="chip mono">{client.id}</span>
                {client.paymentTerms && <span className="chip">Paiement {client.paymentTerms}</span>}
              </div>
              <dl className="meta">
                <dt>Commercial</dt><dd>{st.rep?.name ?? "—"}</dd>
                {client.notes && <><dt>À savoir</dt><dd>{client.notes}</dd></>}
                {client.revenue12m != null && <><dt>CA 12 mois</dt><dd className="num">{eur(client.revenue12m)}</dd></>}
                {st.clientMatch && <><dt>Reconnu par</dt><dd>{st.clientMatch.why}</dd></>}
              </dl>
            </>
          ) : (
            <>
              <p className="client-name">Nouveau client</p>
              <p className="text-2">Aucun client connu ne correspond à l&apos;expéditeur ni au message. Le prix suit la marge cible d&apos;Acme, sans historique.</p>
              <dl className="meta"><dt>Commercial</dt><dd>{st.rep?.name ?? "—"}</dd></dl>
            </>
          )}
        </section>
      </div>

      <section className="section">
        <h2 className="section-title"><ListChecks aria-hidden /> Devis proposé</h2>
        {st.priced ? (
          <ReviewForm runId={run.id} lines={st.priced.lines} role={role} status={run.status} managerViaN8n={!!run.n8n_resume_url}
            totalHt={st.priced.totalHt} margin={st.priced.margin} validUntil={st.draft?.validUntil ?? null} validityDays={st.draft?.validityDays ?? null}
            reference={st.extraction?.customerReference ?? null} clientName={client?.name ?? "Nouveau client"} />
        ) : <div className="card empty">Pas encore chiffré</div>}
      </section>

      {st.flags?.optionalQuestions && st.flags.optionalQuestions.length > 0 && (
        <div className="notice"><Info aria-hidden /><div><b>Questions facultatives</b><div className="text-2 small">Le catalogue tranche déjà ces points, à poser seulement si besoin</div><ul>{st.flags.optionalQuestions.map((q, i) => <li key={i}>{q}</li>)}</ul></div></div>
      )}
      {st.notes && st.notes.length > 0 && (
        <div className="notice"><Info aria-hidden /><div><b>Remarques</b><ul>{st.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div></div>
      )}

      <section className="section card card-pad">
        <h2><Mail aria-hidden /> Réponse préparée pour le client</h2>
        <p className="text-2 small" style={{ marginTop: -4 }}>Le commercial l&apos;envoie lui-même, depuis sa boîte</p>
        <p className="quote-msg" style={{ fontSize: 14, lineHeight: "22px" }}>{st.draft?.clientText ?? "—"}</p>
      </section>

      <section className="section grid-2">
        <div className="card card-pad">
          <h2><Route aria-hidden /> Chemin suivi par la demande</h2>
          <ol className="path">
            {steps.map((s) => {
              const Icon = STEP_ICON[s.status] ?? Check;
              const info = NODE_INFO[s.node] ?? { title: s.node, help: "" };
              return (
                <li key={s.seq}>
                  <span className={`node ${s.status}`}><Icon aria-hidden /></span>
                  <div style={{ minWidth: 0 }}>
                    <div className="step-title">{info.title}{s.status === "llm" && <span className="tag-llm"> · IA</span>}{s.status === "cache" && <span className="muted small"> · mémoire</span>}{s.status === "interrupted" && <span className="muted small"> · en attente</span>}</div>
                    <div className="step-note">{s.note ?? info.help}</div>
                    <details>
                      <summary>Détails techniques</summary>
                      <div className="io">
                        <div><div className="muted small" style={{ marginTop: 8 }}>Entrée</div><pre>{JSON.stringify(s.input, null, 2)}</pre></div>
                        <div><div className="muted small" style={{ marginTop: 8 }}>Sortie</div><pre>{JSON.stringify(s.output, null, 2)}</pre></div>
                      </div>
                    </details>
                  </div>
                  <span className="step-meta">{s.ms} ms</span>
                </li>
              );
            })}
          </ol>
          {skipped.length > 0 && <p className="skipped">Étapes non nécessaires pour cette demande : {skipped.map((n) => NODE_INFO[n].title.toLowerCase()).join(", ")}</p>}
          <details style={{ marginTop: 16 }}>
            <summary className="muted small" style={{ cursor: "pointer" }}>Voir le graphe complet</summary>
            <MermaidGraph code={mermaid} statuses={statuses} />
          </details>
        </div>

        <div className="card card-pad">
          <h2><Coins aria-hidden /> Coût et temps de traitement</h2>
          <dl className="meta" style={{ marginTop: 0 }}>
            <dt>Coût IA</dt><dd className="num">{calls.length ? `${usd(costTotal, 5)} · ${calls.length} appel(s)` : "0 $ · aucun appel"}</dd>
            <dt>Lecture</dt><dd>{st.extractionSource || "—"}</dd>
            <dt>Temps machine</dt><dd className="num">{(totalMs / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} s</dd>
            {run.n8n_execution_id && <><dt>Exécution n8n</dt><dd className="mono">#{run.n8n_execution_id}</dd></>}
          </dl>
          {calls.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 16 }}>
              <table className="table">
                <thead><tr><th>Modèle</th><th className="r">Entrée</th><th className="r">Sortie</th><th className="r">Coût</th></tr></thead>
                <tbody>{calls.map((c, i) => (
                  <tr key={i}><td className="mono small">{c.model}</td><td className="r">{c.input_tokens}{c.cache_read_tokens ? <span className="muted"> +{c.cache_read_tokens} cache</span> : null}</td><td className="r">{c.output_tokens}</td><td className="r">{usd(Number(c.cost_usd), 5)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <p className="muted small" style={{ marginTop: 12 }}>Prix publics Anthropic, à titre de suivi. Dernière mise à jour {when(run.updated_at)}</p>
        </div>
      </section>
    </div>
  );
}
