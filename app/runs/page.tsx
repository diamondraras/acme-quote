import Link from "next/link";
import { sql } from "@/src/db/client";
import { STATUS_LABEL, eur, usd, when } from "@/src/ui";
import ChannelIcon from "../components/ChannelIcon";
export const dynamic = "force-dynamic";

const TABS = [
  { key: "", label: "Toutes" },
  { key: "awaiting_review", label: "À valider" },
  { key: "awaiting_manager", label: "Chez Marc" },
  { key: "approved", label: "Validées" },
  { key: "rejected", label: "Refusées" },
];

export default async function Runs({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  const statut = (await searchParams).statut ?? "";
  const runs = await sql`
    select r.id, r.external_id, r.channel, r.sender, r.status, r.total_ht, r.needs_manager, r.needs_clarification, r.raw_text,
           r.created_at, c.name as client, rp.name as rep
    from runs r
    left join clients c on c.tenant_id = r.tenant_id and c.id = r.client_id
    left join reps rp on rp.tenant_id = r.tenant_id and rp.code = r.rep_code
    where ${statut ? sql`r.status = ${statut}` : sql`true`}
    order by r.created_at desc limit 300`;
  const counts = await sql<{ status: string; n: number }[]>`select status, count(*)::int n from runs group by status`;
  const count = (k: string) => (k ? counts.find((c) => c.status === k)?.n ?? 0 : counts.reduce((a, c) => a + c.n, 0));
  const [k] = await sql`select coalesce(sum(total_ht) filter (where status = 'approved'), 0)::float validated,
      coalesce(sum(llm_cost_usd), 0)::float cost, count(*) filter (where llm_calls > 0)::int with_llm, count(*)::int n from runs`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Demandes de devis</h1>
          <p>Tous canaux confondus : email, WhatsApp, SMS et saisie manuelle</p>
        </div>
        <Link href="/new" className="btn">Saisir une demande</Link>
      </div>

      <div className="stats">
        <div className="card stat"><div className="label">À valider</div><div className="value">{count("awaiting_review")}</div><div className="sub">par les commerciaux</div></div>
        <div className="card stat"><div className="label">Chez Marc</div><div className="value">{count("awaiting_manager")}</div><div className="sub">marge basse, gros montant ou concurrent</div></div>
        <div className="card stat"><div className="label">Montant validé</div><div className="value accent">{eur(k.validated)}</div><div className="sub">{count("approved")} devis validés</div></div>
        <div className="card stat"><div className="label">Coût IA total</div><div className="value">{usd(k.cost, 3)}</div><div className="sub">{k.with_llm} demande(s) sur {k.n} ont eu besoin de l&apos;IA</div></div>
      </div>

      <div className="card">
        <nav className="tabs" aria-label="Filtrer par statut" style={{ padding: "0 12px" }}>
          {TABS.map((t) => (
            <Link key={t.key} href={t.key ? `/runs?statut=${t.key}` : "/runs"} className={statut === t.key ? "on" : ""}>
              {t.label}<span className="count">{count(t.key)}</span>
            </Link>
          ))}
        </nav>
        <div className="list">
          {runs.length > 0 && (
            <div className="row list-head"><span>Statut</span><span>Client et demande</span><span>Reçue via</span><span className="amount">Montant HT</span><span className="when">Reçue</span></div>
          )}
          {runs.map((r) => (
            <Link key={r.id} href={`/runs/${r.id}`} className="row">
              <span className="status"><span className={`dot ${r.status}`} />{STATUS_LABEL[r.status] ?? r.status}</span>
              <span className="cell-who" style={{ minWidth: 0 }}>
                <div className="who">{r.client ?? "Nouveau client"}{r.needs_clarification ? <span className="flag-inline"> · à clarifier</span> : null}</div>
                <div className="what">{r.raw_text}</div>
              </span>
              <span className="via"><ChannelIcon channel={r.channel} /><span>{r.rep ?? r.channel}</span></span>
              <span className="amount num">{r.total_ht ? eur(r.total_ht) : <span className="muted">à chiffrer</span>}</span>
              <span className="when">{when(r.created_at)}</span>
            </Link>
          ))}
          {!runs.length && <div className="empty">Aucune demande ici pour l&apos;instant</div>}
        </div>
      </div>
    </>
  );
}
