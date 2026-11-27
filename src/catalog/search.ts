/**
 * Hybrid catalog retrieval ("RAG" over the SAP catalog):
 *   1. structured filter on attributes the request states (subfamily, Ø, length, norm, material) — exact, cheap;
 *   2. progressive relaxation when nothing matches (logged, lowers confidence);
 *   3. ranking with pgvector cosine (local e5 embeddings) + pg_trgm similarity for free-text products (Divers, Mastics…).
 * Results are grouped by equivalence_key: one group = one physical product sold by 1–3 suppliers.
 */
import { sql } from "../db/client";
import type { CatalogItem, ExtractedLine } from "../types";
import { embedOne, toPgVector } from "../lib/embeddings";
import { materialClass } from "./keys";
import { norm } from "../lib/normalize";

export interface GroupCandidate {
  equivalenceKey: string;
  items: CatalogItem[];
  score: number;
  label: string;
}

export interface SearchResult {
  groups: GroupCandidate[];
  confidence: number;
  why: string[];
}

const REQUIRED: Record<string, ("diameter" | "length" | "norm" | "material")[]> = {
  "Vis métaux": ["diameter", "length", "norm", "material"],
  "Écrous": ["diameter", "norm", "material"],
  "Rondelles": ["diameter", "material"],
  "Tiges filetées": ["diameter", "length"],
  "Vis bardage autoforeuses": ["diameter", "length"],
  "Vis bois": ["diameter", "length"],
  "Chevilles nylon": ["diameter"],
  "Forets métal": ["diameter"],
  "Forets béton": ["diameter"],
  "Scellement chimique": ["material"],
};

type Row = CatalogItem & { cos: number; trgm: number };

async function query(tenantId: string, l: ExtractedLine, use: Set<string>, qvec: string, qtext: string): Promise<Row[]> {
  const mc = materialClass(l.material);
  const rows = await sql<Row[]>`
    select sap_ref as "sapRef", supplier, supplier_ref as "supplierRef", label, family, subfamily, diameter, length, material, finish, norm,
           pack_size as "packSize", sale_unit as "saleUnit", purchase_price as "purchasePrice", stock, lead_time_days as "leadTimeDays",
           equivalence_key as "equivalenceKey",
           1 - (embedding <=> ${qvec}::vector) as cos,
           similarity(search_text, ${qtext}) as trgm
    from catalog_items
    where tenant_id = ${tenantId}
      ${l.subfamily && use.has("subfamily") ? sql`and subfamily = ${l.subfamily}` : sql``}
      ${l.diameter != null && use.has("diameter") ? sql`and diameter = ${l.diameter}` : sql``}
      ${l.length != null && use.has("length") ? sql`and length = ${l.length}` : sql``}
      ${l.norm && use.has("norm") ? sql`and norm = ${l.norm}` : sql``}
      ${mc && use.has("material") ? (mc === "a2" ? sql`and material ilike '%inox%'` : mc === "zb" ? sql`and (material is null or material not ilike '%inox%')` : sql`and material ilike ${"%" + mc + "%"}`) : sql``}
    order by cos desc
    limit 400`;
  return rows.map((r) => ({ ...r, cos: Number(r.cos), trgm: Number(r.trgm) }));
}

export async function searchCatalog(tenantId: string, l: ExtractedLine, lineKeyHint?: string | null): Promise<SearchResult> {
  const why: string[] = [];
  const qtext = norm([l.raw, ...(l.keywords ?? [])].join(" "));
  const qvec = toPgVector(await embedOne(qtext, "query"));

  // L3 cache: a human previously mapped this exact line text to a product group
  if (lineKeyHint) {
    const rows = await sql<Row[]>`select sap_ref as "sapRef", supplier, supplier_ref as "supplierRef", label, family, subfamily, diameter, length, material, finish, norm,
      pack_size as "packSize", sale_unit as "saleUnit", purchase_price as "purchasePrice", stock, lead_time_days as "leadTimeDays", equivalence_key as "equivalenceKey", 1 as cos, 1 as trgm
      from catalog_items where tenant_id = ${tenantId} and equivalence_key = ${lineKeyHint}`;
    if (rows.length) return { groups: group(rows), confidence: 0.97, why: ["cache L3 : correspondance validée par un humain"] };
  }

  const attrs = ["subfamily", "diameter", "length", "norm", "material"];
  const relaxOrder = ["length", "norm", "material", "diameter", "subfamily"];
  let use = new Set(attrs);
  let rows = await query(tenantId, l, use, qvec, qtext);
  const relaxed: string[] = [];
  const isSet = (a: string) => a === "material" ? !!materialClass(l.material) : (l as Record<string, unknown>)[a] != null;
  // material is meaningless for free-text families (a "disque inox" is a disc FOR stainless steel)
  if (["Disques", "Divers", "Mastics", "Mousses", "Forets métal", "Forets béton"].includes(l.subfamily ?? "")) use.delete("material");
  if (["Disques", "Divers", "Mastics", "Mousses", "Scellement chimique", "Forets métal", "Forets béton"].includes(l.subfamily ?? "")) use.delete("length");
  if (!use.has("material")) rows = await query(tenantId, l, use, qvec, qtext);
  for (const a of relaxOrder) {
    if (rows.length) break;
    if (!isSet(a) || !use.has(a)) continue;
    use.delete(a); relaxed.push(a);
    rows = await query(tenantId, l, use, qvec, qtext);
  }
  if (relaxed.length) why.push(`aucune correspondance exacte : critères relâchés (${relaxed.join(", ")})`);
  if (!rows.length) return { groups: [], confidence: 0, why: [...why, "aucun article trouvé"] };

  const groups = group(rows, qtext);
  const required = l.subfamily ? REQUIRED[l.subfamily] ?? [] : [];
  const missing = required.filter((k) => l[k] == null);
  let confidence: number;
  if (!l.subfamily) { confidence = Math.min(0.5, groups[0].score); why.push("famille produit non identifiée : recherche sémantique seule"); }
  else if (groups.length === 1) { confidence = relaxed.length ? 0.55 : 0.95; why.push(`1 produit correspond (${groups[0].items.length} fournisseur(s))`); }
  else {
    const margin = groups[0].score - groups[1].score;
    confidence = margin > 0.08 ? 0.75 : 0.35;
    why.push(`${groups.length} produits possibles, écart de score ${margin.toFixed(2)}`);
  }
  if (missing.length) why.push(`attributs non précisés : ${missing.join(", ")}`);
  // material is the only missing attribute and groups differ only by material -> standard steel by default
  if (missing.length === 1 && missing[0] === "material" && groups.length === 2) {
    const zb = groups.find((g) => g.equivalenceKey.endsWith("|zb"));
    if (zb) {
      groups.splice(groups.indexOf(zb), 1); groups.unshift(zb);
      confidence = 0.7;
      why.push("matière non précisée : acier 8.8 zingué proposé par défaut, variante inox en alternative");
    }
  }
  if (relaxed.length) confidence = Math.min(confidence, 0.55);
  return { groups: groups.slice(0, 5), confidence, why };
}

const STOP = new Set(["des", "les", "une", "pour", "avec", "env", "boites", "boite", "pieces", "piece", "cartouches", "chaque", "merci", "bonjour", "besoin", "urgent"]);
const stem = (w: string) => (w.length > 3 ? w.replace(/(s|x)$/, "") : w);
/** share of the request's content words found in the label (decisive for free-text families) */
function lexical(qtext: string, label: string): number {
  const q = [...new Set(norm(qtext).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)).map(stem))];
  if (!q.length) return 0;
  const lab = new Set(norm(label).split(/[^a-z0-9]+/).map(stem));
  return q.filter((w) => lab.has(w)).length / q.length;
}

function group(rows: Row[], qtext = ""): GroupCandidate[] {
  const m = new Map<string, Row[]>();
  for (const r of rows) m.set(r.equivalenceKey, [...(m.get(r.equivalenceKey) ?? []), r]);
  return [...m.entries()]
    .map(([k, items]) => ({
      equivalenceKey: k,
      items: items.map(({ cos, trgm, ...it }) => it),
      score: Math.max(...items.map((i) => 0.45 * i.cos + 0.2 * i.trgm + 0.35 * lexical(qtext, i.label))),
      label: items[0].label,
    }))
    .sort((a, b) => b.score - a.score);
}

export async function itemsByKey(tenantId: string, key: string): Promise<CatalogItem[]> {
  return sql<CatalogItem[]>`select sap_ref as "sapRef", supplier, supplier_ref as "supplierRef", label, family, subfamily, diameter, length, material, finish, norm,
      pack_size as "packSize", sale_unit as "saleUnit", purchase_price as "purchasePrice", stock, lead_time_days as "leadTimeDays", equivalence_key as "equivalenceKey"
      from catalog_items where tenant_id = ${tenantId} and equivalence_key = ${key}`;
}

export async function itemBySap(tenantId: string, sapRef: string): Promise<CatalogItem | null> {
  const r = await sql<CatalogItem[]>`select sap_ref as "sapRef", supplier, supplier_ref as "supplierRef", label, family, subfamily, diameter, length, material, finish, norm,
      pack_size as "packSize", sale_unit as "saleUnit", purchase_price as "purchasePrice", stock, lead_time_days as "leadTimeDays", equivalence_key as "equivalenceKey"
      from catalog_items where tenant_id = ${tenantId} and sap_ref = ${sapRef}`;
  return r[0] ?? null;
}
