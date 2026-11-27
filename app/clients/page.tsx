import Link from "next/link";
import { sql } from "@/src/db/client";
import { eur, pct } from "@/src/ui";
export const dynamic = "force-dynamic";

export default async function Clients({ searchParams }: { searchParams: Promise<{ segment?: string }> }) {
  const segment = (await searchParams).segment ?? "";
  const clients = await sql`
    select c.id, c.name, c.segment, c.revenue_12m, c.seniority_years, c.payment_terms, c.notes, rp.name rep,
      (select count(*)::int from quote_history h where h.tenant_id = c.tenant_id and h.client_id = c.id) quotes,
      (select count(*)::int from quote_history h where h.tenant_id = c.tenant_id and h.client_id = c.id and h.status = 'Gagné') won,
      (select percentile_cont(0.5) within group (order by h.margin) from quote_history h where h.tenant_id = c.tenant_id and h.client_id = c.id and h.status = 'Gagné')::float median_won,
      (select count(*)::int from runs r where r.tenant_id = c.tenant_id and r.client_id = c.id) requests
    from clients c left join reps rp on rp.tenant_id = c.tenant_id and rp.code = c.rep_code
    where ${segment ? sql`c.segment = ${segment}` : sql`true`}
    order by c.revenue_12m desc nulls last, c.name`;
  const segments = await sql<{ segment: string; n: number }[]>`select segment, count(*)::int n from clients group by segment order by segment`;
  const total = segments.reduce((a, s) => a + s.n, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Clients</h1>
          <p>Les comptes Acme, leur commercial et ce que l&apos;historique dit de leurs prix</p>
        </div>
      </div>
      <div className="card">
        <nav className="tabs" aria-label="Filtrer par segment" style={{ padding: "0 12px" }}>
          <Link href="/clients" className={!segment ? "on" : ""}>Tous<span className="count">{total}</span></Link>
          {segments.map((s) => <Link key={s.segment} href={`/clients?segment=${encodeURIComponent(s.segment)}`} className={segment === s.segment ? "on" : ""}>{s.segment}<span className="count">{s.n}</span></Link>)}
        </nav>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Client</th><th>Segment</th><th>Commercial</th><th className="r">CA 12 mois</th><th className="r">Devis gagnés</th><th className="r">Marge habituelle</th><th>À savoir</th><th className="r">Demandes</th></tr></thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/clients/${c.id}`} style={{ fontWeight: 500 }}>{c.name}</Link><div className="muted small mono">{c.id} · client depuis {c.seniority_years} ans</div></td>
                  <td className="text-2">{c.segment}</td>
                  <td className="text-2">{c.rep ?? "—"}</td>
                  <td className="r">{eur(c.revenue_12m)}</td>
                  <td className="r">{c.quotes ? `${c.won}/${c.quotes}` : "—"}</td>
                  <td className="r">{c.median_won != null ? pct(c.median_won) : <span className="muted">segment</span>}</td>
                  <td className="text-2 small">{c.notes ?? ""}</td>
                  <td className="r">{c.requests || <span className="muted">0</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>Marge habituelle : médiane des devis gagnés du client, utilisée comme point de départ du prix. Sans historique, le segment sert de référence</p>
    </>
  );
}
