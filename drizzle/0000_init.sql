CREATE TABLE "catalog_items" (
	"tenant_id" text NOT NULL,
	"sap_ref" text NOT NULL,
	"supplier" text NOT NULL,
	"supplier_ref" text,
	"label" text NOT NULL,
	"family" text NOT NULL,
	"subfamily" text NOT NULL,
	"diameter" real,
	"length" real,
	"material" text,
	"finish" text,
	"norm" text,
	"pack_size" integer NOT NULL,
	"sale_unit" text NOT NULL,
	"purchase_price" real NOT NULL,
	"stock" integer NOT NULL,
	"lead_time_days" integer NOT NULL,
	"equivalence_key" text NOT NULL,
	"search_text" text NOT NULL,
	"embedding" vector(384),
	CONSTRAINT "catalog_items_tenant_id_sap_ref_pk" PRIMARY KEY("tenant_id","sap_ref")
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"tenant_id" text NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"segment" text NOT NULL,
	"rep_code" text,
	"seniority_years" integer,
	"revenue_12m" real,
	"payment_terms" text,
	"notes" text,
	"traits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "clients_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "extraction_cache" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"text_hash" text NOT NULL,
	"client_id" text,
	"normalized_text" text NOT NULL,
	"embedding" vector(384),
	"extraction" jsonb NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"validated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "line_cache" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"line_key" text NOT NULL,
	"equivalence_key" text NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quote_history" (
	"tenant_id" text NOT NULL,
	"quote_no" text NOT NULL,
	"date" timestamp NOT NULL,
	"client_id" text NOT NULL,
	"sap_ref" text NOT NULL,
	"label" text NOT NULL,
	"qty_packs" real NOT NULL,
	"unit_purchase" real NOT NULL,
	"unit_sale" real NOT NULL,
	"margin" real NOT NULL,
	"amount" real NOT NULL,
	"status" text NOT NULL,
	"channel" text,
	"response_hours" real,
	CONSTRAINT "quote_history_tenant_id_quote_no_pk" PRIMARY KEY("tenant_id","quote_no")
);
--> statement-breakpoint
CREATE TABLE "quotes" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"run_id" text NOT NULL,
	"quote_no" text NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"total_ht" real NOT NULL,
	"margin" real NOT NULL,
	"valid_until" timestamp NOT NULL,
	"approved_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reps" (
	"tenant_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"role" text,
	"phone" text,
	"email" text,
	"channels" text,
	CONSTRAINT "reps_tenant_id_code_pk" PRIMARY KEY("tenant_id","code")
);
--> statement-breakpoint
CREATE TABLE "run_steps" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"seq" integer NOT NULL,
	"node" text NOT NULL,
	"status" text NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"ms" integer NOT NULL,
	"llm_tokens" integer DEFAULT 0,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"external_id" text,
	"channel" text NOT NULL,
	"sender" text,
	"raw_text" text NOT NULL,
	"status" text NOT NULL,
	"client_id" text,
	"rep_code" text,
	"total_ht" real,
	"margin" real,
	"needs_manager" boolean DEFAULT false,
	"needs_clarification" boolean DEFAULT false,
	"llm_calls" integer DEFAULT 0,
	"cache_level" text,
	"n8n_resume_url" text,
	"n8n_execution_id" text,
	"result" jsonb,
	"decision" jsonb,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tenant_channels" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"channel" text NOT NULL,
	"address" text NOT NULL,
	"rep_code" text
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"pricing_rules" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extraction_cache" ADD CONSTRAINT "extraction_cache_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_cache" ADD CONSTRAINT "line_cache_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_history" ADD CONSTRAINT "quote_history_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reps" ADD CONSTRAINT "reps_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_steps" ADD CONSTRAINT "run_steps_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_channels" ADD CONSTRAINT "tenant_channels_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_eq" ON "catalog_items" USING btree ("tenant_id","equivalence_key");--> statement-breakpoint
CREATE UNIQUE INDEX "extraction_cache_hash" ON "extraction_cache" USING btree ("tenant_id","text_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "line_cache_key" ON "line_cache" USING btree ("tenant_id","line_key");--> statement-breakpoint
CREATE INDEX "run_steps_run" ON "run_steps" USING btree ("run_id","seq");--> statement-breakpoint
CREATE INDEX "runs_tenant" ON "runs" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_channels_addr" ON "tenant_channels" USING btree ("channel","address");