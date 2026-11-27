/**
 * Multi-tenant schema (Cadens shared database). Every business table carries tenant_id;
 * in production Supabase RLS policies restrict rows to `tenant_id = auth.jwt()->>'tenant_id'`.
 */
import {
  pgTable, text, integer, real, boolean, jsonb, timestamp, serial, uniqueIndex, index, vector, primaryKey,
} from "drizzle-orm/pg-core";

export const EMBED_DIM = 384;

export const tenants = pgTable("tenants", {
  id: text("id").primaryKey(), // "acme"
  name: text("name").notNull(),
  pricingRules: jsonb("pricing_rules").notNull(), // see src/pricing/rules.ts
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Maps an inbound address / phone number to a tenant and a rep (one central inbox per channel). */
export const tenantChannels = pgTable("tenant_channels", {
  id: serial("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  channel: text("channel").notNull(), // email | whatsapp | sms | chat | webhook
  address: text("address").notNull(), // contact@acme-quinca.fr, h.rakoto@..., +33612345601
  repCode: text("rep_code"),
}, (t) => [uniqueIndex("tenant_channels_addr").on(t.channel, t.address)]);

export const reps = pgTable("reps", {
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  role: text("role"),
  phone: text("phone"),
  email: text("email"),
  channels: text("channels"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.code] })]);

export const clients = pgTable("clients", {
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  id: text("id").notNull(), // CLI-001
  name: text("name").notNull(),
  segment: text("segment").notNull(), // BTP | Industrie | Artisan | Collectivité
  repCode: text("rep_code"),
  seniorityYears: integer("seniority_years"),
  revenue12m: real("revenue_12m"),
  paymentTerms: text("payment_terms"),
  notes: text("notes"),
  /** derived from notes: price_sensitive, often_urgent, brand_locked, late_payer */
  traits: jsonb("traits").$type<string[]>().notNull().default([]),
  aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const catalogItems = pgTable("catalog_items", {
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  sapRef: text("sap_ref").notNull(),
  supplier: text("supplier").notNull(),
  supplierRef: text("supplier_ref"),
  label: text("label").notNull(),
  family: text("family").notNull(),
  subfamily: text("subfamily").notNull(),
  diameter: real("diameter"),
  length: real("length"),
  material: text("material"),
  finish: text("finish"),
  norm: text("norm"),
  packSize: integer("pack_size").notNull(),
  saleUnit: text("sale_unit").notNull(),
  purchasePrice: real("purchase_price").notNull(), // HT per pack
  stock: integer("stock").notNull(), // in packs
  leadTimeDays: integer("lead_time_days").notNull(),
  /** same physical product across suppliers share this key */
  equivalenceKey: text("equivalence_key").notNull(),
  searchText: text("search_text").notNull(),
  embedding: vector("embedding", { dimensions: EMBED_DIM }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.sapRef] }),
  index("catalog_eq").on(t.tenantId, t.equivalenceKey),
]);

export const quoteHistory = pgTable("quote_history", {
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  quoteNo: text("quote_no").notNull(),
  date: timestamp("date", { mode: "date" }).notNull(),
  clientId: text("client_id").notNull(),
  sapRef: text("sap_ref").notNull(),
  label: text("label").notNull(),
  qtyPacks: real("qty_packs").notNull(),
  unitPurchase: real("unit_purchase").notNull(),
  unitSale: real("unit_sale").notNull(),
  margin: real("margin").notNull(), // (PV-PA)/PV
  amount: real("amount").notNull(),
  status: text("status").notNull(), // Gagné | Perdu | Sans réponse
  channel: text("channel"),
  responseHours: real("response_hours"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.quoteNo] })]);

/** One row per incoming request processed by the LangGraph pipeline. */
export const runs = pgTable("runs", {
  id: text("id").primaryKey(), // uuid = LangGraph thread_id
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  externalId: text("external_id"), // DEM-01, gmail message id…
  channel: text("channel").notNull(),
  sender: text("sender"),
  rawText: text("raw_text").notNull(),
  status: text("status").notNull(), // running | awaiting_review | awaiting_manager | approved | rejected | error
  clientId: text("client_id"),
  repCode: text("rep_code"),
  totalHt: real("total_ht"),
  margin: real("margin"),
  needsManager: boolean("needs_manager").default(false),
  needsClarification: boolean("needs_clarification").default(false),
  llmCalls: integer("llm_calls").default(0),
  llmCostUsd: real("llm_cost_usd").default(0),
  cacheLevel: text("cache_level"), // L1 | L2 | L3 | none
  n8nResumeUrl: text("n8n_resume_url"),
  n8nExecutionId: text("n8n_execution_id"),
  result: jsonb("result"), // last graph state snapshot (draft quote)
  decision: jsonb("decision"),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [index("runs_tenant").on(t.tenantId, t.createdAt)]);

/** Input / output of each graph node, for the human-validation UI. */
export const runSteps = pgTable("run_steps", {
  id: serial("id").primaryKey(),
  runId: text("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
  seq: integer("seq").notNull(),
  node: text("node").notNull(),
  status: text("status").notNull(), // ok | skipped | cache | llm | error | interrupted
  input: jsonb("input"),
  output: jsonb("output"),
  ms: integer("ms").notNull(),
  llmTokens: integer("llm_tokens").default(0),
  note: text("note"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("run_steps_run").on(t.runId, t.seq)]);

/** L1 (exact) + L2 (semantic) request-level extraction cache. */
export const extractionCache = pgTable("extraction_cache", {
  id: serial("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  textHash: text("text_hash").notNull(),
  clientId: text("client_id"),
  normalizedText: text("normalized_text").notNull(),
  embedding: vector("embedding", { dimensions: EMBED_DIM }),
  extraction: jsonb("extraction").notNull(),
  hits: integer("hits").notNull().default(0),
  validated: boolean("validated").notNull().default(false), // only human-validated extractions are reused semantically
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("extraction_cache_hash").on(t.tenantId, t.textHash)]);

/** L3: normalized line text -> resolved equivalence key (learned from validations). */
export const lineCache = pgTable("line_cache", {
  id: serial("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  lineKey: text("line_key").notNull(),
  equivalenceKey: text("equivalence_key").notNull(),
  hits: integer("hits").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("line_cache_key").on(t.tenantId, t.lineKey)]);

export const quotes = pgTable("quotes", {
  id: serial("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  runId: text("run_id").notNull().references(() => runs.id),
  quoteNo: text("quote_no").notNull(),
  clientId: text("client_id"),
  payload: jsonb("payload").notNull(), // SAP-ready JSON
  totalHt: real("total_ht").notNull(),
  margin: real("margin").notNull(),
  validUntil: timestamp("valid_until", { mode: "date" }).notNull(),
  approvedBy: text("approved_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** One row per LLM API call, for cost tracking (USD, list prices). */
export const llmCalls = pgTable("llm_calls", {
  id: serial("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  runId: text("run_id").references(() => runs.id, { onDelete: "set null" }),
  node: text("node").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
  costUsd: real("cost_usd").notNull(),
  ms: integer("ms").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("llm_calls_tenant").on(t.tenantId, t.createdAt)]);
