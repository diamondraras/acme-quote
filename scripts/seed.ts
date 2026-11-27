/**
 * Seeds the "acme" tenant from the case-study workbook (read-only copy of SAP catalog + history).
 * Usage: pnpm seed [path/to/Acme_cas_pratique_donnees.xlsx]
 */
import * as XLSX from "xlsx";
import { readFileSync, writeFileSync } from "node:fs";
import { db, sql, schema } from "../src/db/client";
import { equivalenceKey, searchText } from "../src/catalog/keys";
import { embed } from "../src/lib/embeddings";
import { DEFAULT_RULES } from "../src/pricing/rules";

const FILE = process.argv[2] ?? "../Acme_cas_pratique_donnees.xlsx";
const TENANT = "acme";

type Cell = string | number | boolean | Date | null | undefined;
const num = (v: Cell) => { if (v === null || v === undefined || v === "" || v === "-") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v: Cell) => (v === null || v === undefined ? null : String(v).trim());
const excelDate = (v: Cell): Date => {
  if (v instanceof Date) return v;
  if (typeof v === "number") return new Date(Math.round((v - 25569) * 86400 * 1000));
  return new Date(String(v));
};

function traitsFromNotes(notes: string | null): string[] {
  const t: string[] = [];
  const n = (notes ?? "").toLowerCase();
  if (n.includes("sensible au prix")) t.push("price_sensitive");
  if (n.includes("urgence")) t.push("often_urgent");
  if (n.includes("même marque")) t.push("brand_locked");
  if (n.includes("retard")) t.push("late_payer");
  if (n.includes("potentiel")) t.push("growth_potential");
  return t;
}

async function main() {
  const wb = XLSX.read(readFileSync(FILE));
  const sheet = (name: string) => { const ws = wb.Sheets[name]; if (!ws) throw new Error(`sheet ${name} missing`); return ws; };
  const rows = (ws: XLSX.WorkSheet) => XLSX.utils.sheet_to_json<Record<string, Cell>>(ws, { defval: null, raw: true });

  console.log("reset tenant", TENANT);
  for (const t of ["run_steps", "quotes", "runs", "extraction_cache", "line_cache", "quote_history", "catalog_items", "clients", "reps", "tenant_channels"]) {
    if (t === "run_steps") await sql.unsafe(`delete from run_steps where run_id in (select id from runs where tenant_id = $1)`, [TENANT]);
    else await sql.unsafe(`delete from ${t} where tenant_id = $1`, [TENANT]);
  }
  await sql`delete from tenants where id = ${TENANT}`;
  await db.insert(schema.tenants).values({ id: TENANT, name: "Acme Quincaillerie", pricingRules: DEFAULT_RULES });

  // Reps + channels (one central inbox / number per channel in front of all of them)
  const repRows = rows(sheet("Commerciaux"));
  for (const r of repRows) {
    const code = str(r["Code"])!;
    await db.insert(schema.reps).values({
      tenantId: TENANT, code, name: str(r["Nom"])!, role: str(r["Rôle"]), phone: str(r["Mobile (fictif)"]),
      email: str(r["Email"]), channels: str(r["Canaux de réception des demandes"]),
    });
    const email = str(r["Email"]);
    const phone = str(r["Mobile (fictif)"])?.replace(/\s/g, "");
    if (email) await db.insert(schema.tenantChannels).values({ tenantId: TENANT, channel: "email", address: email, repCode: code });
    if (phone) await db.insert(schema.tenantChannels).values({ tenantId: TENANT, channel: "phone", address: phone, repCode: code });
  }
  await db.insert(schema.tenantChannels).values({ tenantId: TENANT, channel: "email", address: "contact@acme-quinca.fr", repCode: null });

  // Clients
  const clientRows = rows(sheet("Clients"));
  for (const r of clientRows) {
    const name = str(r["Raison sociale"])!;
    const notes = str(r["Notes commerciales"]);
    const base = name.replace(/\(fictif\)|\(fictive\)/gi, "").trim();
    await db.insert(schema.clients).values({
      tenantId: TENANT, id: str(r["ID client"])!, name, segment: str(r["Segment"])!, repCode: str(r["Commercial attitré"]),
      seniorityYears: num(r["Ancienneté (ans)"]), revenue12m: num(r["CA 12 mois (€ HT)"]), paymentTerms: str(r["Conditions de paiement"]),
      notes, traits: traitsFromNotes(notes), aliases: [base, base.replace(/^(Ets|SAS|SNC)\s+/i, "").replace(/\s+(SAS|& Fils)$/i, "")],
    });
  }

  // Catalog
  const cat = rows(sheet("Catalogue")).map((r) => {
    const item = {
      sapRef: str(r["Réf SAP"])!, supplier: str(r["Fournisseur"])!, supplierRef: str(r["Réf fournisseur"]), label: str(r["Libellé"])!,
      family: str(r["Famille"])!, subfamily: str(r["Sous-famille"])!, diameter: num(r["Ø (mm)"]), length: num(r["Longueur (mm)"]),
      material: str(r["Matière"]) === "-" ? null : str(r["Matière"]), finish: str(r["Finition"]) === "-" ? null : str(r["Finition"]),
      norm: str(r["Norme"]) === "-" ? null : str(r["Norme"]), packSize: num(r["Conditionnement"]) ?? 1, saleUnit: str(r["Unité de vente"]) ?? "pièce",
      purchasePrice: num(r["Prix achat HT (€)"])!, stock: num(r["Stock Acme"]) ?? 0, leadTimeDays: num(r["Délai fournisseur (j)"]) ?? 0,
    };
    return { ...item, equivalenceKey: equivalenceKey(item), searchText: searchText(item) };
  });
  console.log(`catalog: ${cat.length} items, embedding…`);
  const vecs = await embed(cat.map((c) => c.searchText), "passage");
  for (let i = 0; i < cat.length; i += 100) {
    const chunk = cat.slice(i, i + 100).map((c, j) => ({ ...c, tenantId: TENANT, embedding: vecs[i + j] }));
    await db.insert(schema.catalogItems).values(chunk);
  }

  // Quote history
  const hist = rows(sheet("Historique devis"));
  for (const r of hist) {
    await db.insert(schema.quoteHistory).values({
      tenantId: TENANT, quoteNo: str(r["N° devis"])!, date: excelDate(r["Date"]), clientId: str(r["ID client"])!, sapRef: str(r["Réf SAP"])!,
      label: str(r["Libellé"])!, qtyPacks: num(r["Qté (cond.)"])!, unitPurchase: num(r["PA unitaire HT (€)"])!, unitSale: num(r["PV unitaire HT (€)"])!,
      margin: num(r["Marge %"])!, amount: num(r["Montant HT (€)"])!, status: str(r["Statut"])!, channel: str(r["Canal d'arrivée"]),
      responseHours: num(r["Délai de réponse (h)"]),
    });
  }

  // Incoming requests -> eval fixtures
  const dem = rows(sheet("Demandes entrantes")).map((r) => ({
    id: str(r["ID"]), channel: str(r["Canal de réception"]), sender: str(r["Expéditeur"]), receivedAt: str(r["Reçue le"]),
    text: str(r["Message brut (tel que reçu)"]), attachment: str(r["Pièce jointe"]) === "—" ? null : str(r["Pièce jointe"]),
  }));
  writeFileSync("eval/requests.json", JSON.stringify(dem, null, 2));

  const [{ n: nc }] = await sql`select count(*)::int n from catalog_items where tenant_id = ${TENANT}`;
  const [{ n: nh }] = await sql`select count(*)::int n from quote_history where tenant_id = ${TENANT}`;
  const [{ n: ncl }] = await sql`select count(*)::int n from clients where tenant_id = ${TENANT}`;
  const [{ n: neq }] = await sql`select count(distinct equivalence_key)::int n from catalog_items where tenant_id = ${TENANT}`;
  console.log({ catalog: nc, equivalenceGroups: neq, history: nh, clients: ncl, requests: dem.length });
  await sql.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
