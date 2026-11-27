import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { sql } from "@/src/db/client";
import { STATUS_LABEL, eur, pct, when } from "@/src/ui";
export const dynamic = "force-dynamic";

const OUTCOME: Record<string, string> = { "Gagné": "approved", "Perdu": "rejected", "Sans réponse": "awaiting_review" };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const [c] = await sql`select c.*, rp.name rep, rp.email rep_email from clients c left join reps rp on rp.tenant_id = c.tenant_id and rp.code = c.rep_code where c.id = ${id}`;
  if (!c) notFound();
  const history = await sql`select h.quote_no, h.date, h.sap_ref, h.label, h.qty_packs, h.unit_sale, h.margin, h.amount, h.status, h.channel, h.response_hours, ci.supplier
    from quote_history h left join catalog_items ci on ci.tenant_id = h.tenant_id and ci.sap_ref = h.sap_ref
    where h.tenant_id = ${c.tenant_id} and h.client_id = ${id} order by h.date desc`;
  const requests = await sql`select id, external_id, status, total_ht, raw_text, created_at from runs where tenant_id = ${c.tenant_id} and client_id = ${id} order by created_at desc`;
  const won = history.filter((h) => h.status === "Gagné");

  return (
    <div className="enter">
      <Link href="/clients" className="crumb"><ArrowLeft aria-hidden /> Clients</Link>
      <div className="page-head"><div><h1>{c.name}</h1><p>{c.segment} · suivi par {c.rep ?? "—"} · client depuis {c.seniority_years} ans</p></div></div>

      <div className="stats">
        <div className="card stat"><div className="label">CA 12 mois</div><div className="value">{eur(c.revenue_12m)}</div><div className="sub">paiement {c.payment_terms}</div></div>
        <div className="card stat"><div className="label">Devis gagnés</div><div className="value">{won.length}/{history.length}</div><div className="sub">sur l&apos;historique récent</div></div>
        <div className="card stat"><div className="label">Marge habituelle</div><div className="value accent">{won.length ? pct([...won].map((h) => Number(h.margin)).sort((a, b) => a - b)[Math.floor(won.length / 2)]) : "—"}</div><div className="sub">médiane des devis gagnés</div></div>
        <div className="card stat"><div className="label">À savoir</div><div className="value" style={{ fontSize: 15, lineHeight: "22px" }}>{c.notes ?? "Rien de particulier"}</div></div>
      </div>

      <section className="card">
        <div className="card-pad" style={{ paddingBottom: 0 }}><h2>Historique des devis</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Article</th><th>Fournisseur</th><th className="r">Qté</th><th className="r">Prix unitaire</th><th className="r">Marge</th><th className="r">Montant</th><th>Issue</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.quote_no}>
                  <td className="num small">{new Date(h.date).toLocaleDateString("fr-FR")}<div className="muted mono small">{h.quote_no}</div></td>
                  <td>{h.label}<div style={{ marginTop: 4 }}><span className="sap">{h.sap_ref}</span></div></td>
                  <td className="text-2 small">{h.supplier ?? "—"}</td>
                  <td className="r">{h.qty_packs}</td>
                  <td className="r">{eur(h.unit_sale)}</td>
                  <td className="r">{pct(Number(h.margin))}</td>
                  <td className="r">{eur(h.amount)}</td>
                  <td><span className="status"><span className={`dot ${OUTCOME[h.status] ?? ""}`} />{h.status}</span><div className="muted small">réponse en {h.response_hours} h</div></td>
                </tr>
              ))}
              {!history.length && <tr><td colSpan={8} className="text-2">Aucun devis dans l&apos;historique</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card section">
        <div className="card-pad" style={{ paddingBottom: 0 }}><h2>Demandes reçues</h2></div>
        <div className="list">
          {requests.map((r) => (
            <Link key={r.id} href={`/runs/${r.id}`} className="row" style={{ gridTemplateColumns: "140px minmax(0,1fr) 120px 96px" }}>
              <span className="status"><span className={`dot ${r.status}`} />{STATUS_LABEL[r.status] ?? r.status}</span>
              <span className="what" style={{ marginTop: 0 }}>{r.raw_text}</span>
              <span className="amount">{r.total_ht ? eur(r.total_ht) : <span className="muted">à chiffrer</span>}</span>
              <span className="when">{when(r.created_at)}</span>
            </Link>
          ))}
          {!requests.length && <div className="empty">Aucune demande de ce client pour l&apos;instant</div>}
        </div>
      </section>
    </div>
  );
}
