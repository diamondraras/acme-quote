import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, sql } from "../src/db/client";

async function main() {
  await sql`create extension if not exists vector`;
  await sql`create extension if not exists pg_trgm`;
  // Outside Supabase (plain Postgres + pgvector), provide the minimal auth.jwt() / authenticated role used by the RLS policies
  await sql.unsafe(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    if not exists (select 1 from pg_namespace where nspname = 'auth') then create schema auth; end if;
    if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'auth' and p.proname = 'jwt') then
      create function auth.jwt() returns jsonb language sql stable as $f$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $f$;
    end if;
  end $$`);
  await migrate(db, { migrationsFolder: "./drizzle" });
  // ANN + trigram indexes (not expressible in drizzle schema)
  await sql`create index if not exists catalog_embedding_hnsw on catalog_items using hnsw (embedding vector_cosine_ops)`;
  await sql`create index if not exists catalog_search_trgm on catalog_items using gin (search_text gin_trgm_ops)`;
  await sql`create index if not exists extraction_cache_hnsw on extraction_cache using hnsw (embedding vector_cosine_ops)`;
  // Multi-tenant isolation (Supabase RLS). The service connects as postgres (bypass); end-user access via PostgREST is scoped.
  for (const t of ["catalog_items", "clients", "reps", "quote_history", "runs", "extraction_cache", "line_cache", "quotes", "tenant_channels"]) {
    await sql.unsafe(`alter table ${t} enable row level security`);
    await sql.unsafe(`drop policy if exists tenant_isolation on ${t}`);
    await sql.unsafe(`create policy tenant_isolation on ${t} for all to authenticated using (tenant_id = (auth.jwt() ->> 'tenant_id')) with check (tenant_id = (auth.jwt() ->> 'tenant_id'))`);
  }
  console.log("migrations applied");
  await sql.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
