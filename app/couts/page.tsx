import Link from "next/link";
import { sql } from "@/src/db/client";
import { PRICES } from "@/src/llm/pricing";
import { usd } from "@/src/ui";
export const dynamic = "force-dynamic";

export default async function Costs() {
  const [t] = await sql`select count(*)::int calls, coalesce(sum(cost_usd), 0)::float cost, coalesce(sum(input_tokens), 0)::int tin,
      coalesce(sum(output_tokens), 0)::int tout, coalesce(sum(cache_read_tokens), 0)::int tcache, count(distinct run_id)::int runs from llm_calls`;
  const [r] = await sql`select count(*)::int n, count(*) filter (where llm_calls = 0)::int free from runs`;
  const byModel = await sql`select model, count(*)::int calls, sum(cost_usd)::float cost, sum(input_tokens)::int tin, sum(output_tokens)::int tout from llm_calls group by model order by cost desc`;
  const byDay = await sql`select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') d, count(*)::int calls, sum(cost_usd)::float cost from llm_calls group by 1 order by 1 desc limit 14`;
  const calls = await sql`select l.id, l.created_at, l.model, l.input_tokens, l.output_tokens, l.cache_read_tokens, l.cost_usd, l.ms, l.run_id,
      r.external_id, c.name client
    from llm_calls l left join runs r on r.id = l.run_id left join clients c on c.tenant_id = r.tenant_id and c.id = r.client_id
    order by l.id desc limit 200`;
  const maxDay = Math.max(...byDay.map((d) => Number(d.cost)), 1e-9);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Coûts IA</h1>
          <p>Chaque appel au modèle de langage, son volume et son coût au tarif public</p>
        </div>
      </div>

      <div className="stats">
        <div className="card stat"><div className="label">Coût total</div><div className="value accent">{usd(t.cost, 4)}</div><div className="sub">depuis la mise en service</div></div>
        <div className="card stat"><div className="label">Appels</div><div className="value">{t.calls}</div><div className="sub">pour {t.runs} demande(s)</div></div>
        <div className="card stat"><div className="label">Coût moyen par appel</div><div className="value">{usd(t.calls ? t.cost / t.calls : 0, 5)}</div><div className="sub">{t.calls ? Math.round((t.tin + t.tout) / t.calls) : 0} tokens en moyenne</div></div>
        <div className="card stat"><div className="label">Demandes sans IA</div><div className="value">{r.free}</div><div className="sub">sur {r.n}, servies par les règles ou la mémoire</div></div>
      </div>

      <div className="grid-2">
        <section className="card card-pad">
          <h2>Coût par jour</h2>
          {byDay.length ? (
            <div className="bars">
              {byDay.map((d) => (
                <div key={d.d} className={`bar-row ${d.d === today ? "today" : ""}`}>
                  <span className="muted num">{new Date(d.d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(2, (100 * Number(d.cost)) / maxDay)}%`, display: "block" }} /></span>
                  <span className="num" style={{ textAlign: "right" }}>{usd(Number(d.cost), 4)}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-2">Aucun appel pour l&apos;instant</p>}
        </section>
        <section className="card card-pad">
          <h2>Par modèle</h2>
          <table className="table">
            <thead><tr><th>Modèle</th><th className="r">Appels</th><th className="r">Coût</th></tr></thead>
            <tbody>
              {byModel.map((m) => <tr key={m.model}><td className="mono small">{m.model}</td><td className="r">{m.calls}</td><td className="r">{usd(Number(m.cost), 4)}</td></tr>)}
              {!byModel.length && <tr><td colSpan={3} className="text-2">—</td></tr>}
            </tbody>
          </table>
          <p className="muted small" style={{ marginTop: 12 }}>
            Tarifs par million de tokens : {Object.entries(PRICES).map(([k, v]) => `${k} ${v.input} $ en entrée, ${v.output} $ en sortie`).join(" · ")}. Lecture de cache à 10 % du prix d&apos;entrée
          </p>
        </section>
      </div>

      <section className="section card">
        <div className="card-pad" style={{ paddingBottom: 0 }}><h2>Détail des appels</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Demande</th><th>Modèle</th><th className="r">Entrée</th><th className="r">Sortie</th><th className="r">Durée</th><th className="r">Coût</th></tr></thead>
            <tbody>
              {calls.map((c) => (
                <tr key={c.id}>
                  <td className="num small">{new Date(c.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
                  <td>{c.run_id ? <Link href={`/runs/${c.run_id}`} style={{ textDecoration: "underline", textDecorationColor: "var(--line-strong)" }}>{c.client ?? "Nouveau client"}{c.external_id ? <span className="muted mono small"> {c.external_id}</span> : null}</Link> : <span className="muted">demande supprimée</span>}</td>
                  <td className="mono small">{c.model}</td>
                  <td className="r">{c.input_tokens}{c.cache_read_tokens ? <span className="muted"> +{c.cache_read_tokens}</span> : null}</td>
                  <td className="r">{c.output_tokens}</td>
                  <td className="r muted">{(c.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s</td>
                  <td className="r">{usd(Number(c.cost_usd), 5)}</td>
                </tr>
              ))}
              {!calls.length && <tr><td colSpan={7} className="text-2">Aucun appel enregistré</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
