import { sql } from "@/src/db/client";
import { eur } from "@/src/ui";
import { norm } from "@/src/lib/normalize";
export const dynamic = "force-dynamic";

interface Item { sap_ref: string; supplier: string; label: string; pack_size: number; sale_unit: string; purchase_price: number; stock: number; lead_time_days: number }

export default async function Catalogue({ searchParams }: { searchParams: Promise<{ q?: string; famille?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const famille = sp.famille ?? "";
  const families = await sql<{ subfamily: string; n: number }[]>`select subfamily, count(distinct equivalence_key)::int n from catalog_items group by subfamily order by subfamily`;
  const words = norm(q).split(/\s+/).filter(Boolean).map((w) => w.replace(/^m(\d+(?:[.,]\d)?x\d+)$/, "$1").replace(",", "."));
  const fold = sql`translate(lower(search_text || ' ' || coalesce(supplier_ref, '') || ' ' || sap_ref), 'éèêëàâäîïôöûüùç', 'eeeeaaaiioouuuc')`;
  const wordFilter = words.reduce((acc, w) => sql`${acc} and ${fold} like ${"%" + w + "%"}`, sql``);
  const groups = await sql`
    select equivalence_key, min(subfamily) subfamily, min(norm) norm, min(diameter) diameter, min(length) length, min(material) material,
      json_agg(json_build_object('sap_ref', sap_ref, 'supplier', supplier, 'label', label, 'pack_size', pack_size, 'sale_unit', sale_unit,
        'purchase_price', purchase_price, 'stock', stock, 'lead_time_days', lead_time_days) order by purchase_price / pack_size) items
    from catalog_items
    where ${famille ? sql`subfamily = ${famille}` : sql`true`} ${wordFilter}
    group by equivalence_key order by min(subfamily), min(diameter) nulls first, min(length) nulls first, min(material) limit 120`;
  const [t] = await sql`select count(*)::int items, count(distinct equivalence_key)::int products, count(distinct supplier)::int suppliers from catalog_items`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Catalogue</h1>
          <p>{t.items} références SAP de {t.suppliers} fournisseurs, regroupées en {t.products} produits équivalents. Prix d&apos;achat HT, comparés à la pièce</p>
        </div>
      </div>
      <form className="actions" style={{ marginBottom: 16 }}>
        <input className="input" name="q" defaultValue={q} placeholder="Rechercher" style={{ width: 280 }} aria-label="Rechercher un article" />
        <select className="input" name="famille" defaultValue={famille} aria-label="Famille">
          <option value="">Toutes les familles</option>
          {families.map((f) => <option key={f.subfamily} value={f.subfamily}>{f.subfamily} ({f.n})</option>)}
        </select>
        <button className="btn" type="submit">Filtrer</button>
      </form>
      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Produit</th><th>Fournisseur et référence</th><th className="r">Conditionnement</th><th className="r">Prix d&apos;achat</th><th className="r">Prix à la pièce</th><th className="r">Stock</th><th className="r">Délai</th></tr></thead>
            <tbody>
              {groups.map((g) => (g.items as Item[]).map((it, i) => (
                <tr key={it.sap_ref} style={i > 0 ? { borderTop: 0 } : undefined}>
                  {i === 0 && (
                    <td rowSpan={(g.items as Item[]).length} style={{ verticalAlign: "top", minWidth: 220 }}>
                      <div style={{ fontWeight: 500 }}>{g.subfamily}{g.norm ? ` ${g.norm}` : ""}</div>
                      <div className="text-2 small">{[g.diameter ? `Ø${g.diameter}` : null, g.length ? `${g.length} mm` : null, g.material].filter(Boolean).join(" · ") || it.label}</div>
                      {(g.items as Item[]).length > 1 && new Set((g.items as Item[]).map((x) => x.pack_size)).size > 1 && <div className="muted small" style={{ marginTop: 4 }}>conditionnements différents selon le fournisseur</div>}
                    </td>
                  )}
                  <td><div className="small">{it.label}</div><div style={{ marginTop: 4, display: "flex", gap: 8, alignItems: "center" }}><span className="sap">{it.sap_ref}</span><span className="muted small">{it.supplier}</span></div></td>
                  <td className="r">{it.pack_size} <span className="muted small">/ {it.sale_unit}</span></td>
                  <td className="r">{eur(it.purchase_price)}</td>
                  <td className="r" style={i === 0 && (g.items as Item[]).length > 1 ? { color: "var(--accent)" } : undefined}>{(it.purchase_price / it.pack_size).toLocaleString("fr-FR", { minimumFractionDigits: 4, maximumFractionDigits: 4 })} €</td>
                  <td className="r">{it.stock > 0 ? it.stock : <span className="muted">rupture</span>}</td>
                  <td className="r muted">{it.lead_time_days} j</td>
                </tr>
              )))}
              {!groups.length && <tr><td colSpan={7} className="text-2">Aucun article ne correspond</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>120 produits affichés au maximum, affinez avec la recherche. Le prix à la pièce le plus bas de chaque produit est mis en avant</p>
    </>
  );
}
