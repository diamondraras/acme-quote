import { sql } from "./db/client";
import type { PricingRules } from "./pricing/rules";
import { DEFAULT_RULES } from "./pricing/rules";
import type { HistoryRow } from "./pricing/engine";

export interface ClientRow { id: string; name: string; segment: string; repCode: string | null; notes: string | null; traits: string[]; aliases: string[]; paymentTerms: string | null; revenue12m: number | null }
export interface RepRow { code: string; name: string; email: string | null; phone: string | null; role: string | null }
export interface HistoryFull extends HistoryRow { label: string; equivalenceKey: string | null; supplier: string | null; packSize: number | null; subfamily: string | null }

export async function loadRules(tenantId: string): Promise<PricingRules> {
  const r = await sql<{ pricing_rules: PricingRules }[]>`select pricing_rules from tenants where id = ${tenantId}`;
  return { ...DEFAULT_RULES, ...(r[0]?.pricing_rules ?? {}) };
}
export const loadClients = (tenantId: string) =>
  sql<ClientRow[]>`select id, name, segment, rep_code as "repCode", notes, traits, aliases, payment_terms as "paymentTerms", revenue_12m as "revenue12m" from clients where tenant_id = ${tenantId}`;
export const loadReps = (tenantId: string) =>
  sql<RepRow[]>`select code, name, email, phone, role from reps where tenant_id = ${tenantId}`;
export async function loadHistory(tenantId: string): Promise<HistoryFull[]> {
  const rows = await sql<HistoryFull[]>`
    select h.quote_no as "quoteNo", h.date, h.client_id as "clientId", h.sap_ref as "sapRef", h.margin, h.status, h.unit_sale as "unitSale",
           h.qty_packs as "qtyPacks", h.label, c.equivalence_key as "equivalenceKey", c.supplier, c.pack_size as "packSize", c.subfamily
    from quote_history h left join catalog_items c on c.tenant_id = h.tenant_id and c.sap_ref = h.sap_ref
    where h.tenant_id = ${tenantId} order by h.date desc`;
  return rows.map((r) => ({ ...r, date: new Date(r.date), margin: Number(r.margin), unitSale: Number(r.unitSale), qtyPacks: Number(r.qtyPacks) }));
}
