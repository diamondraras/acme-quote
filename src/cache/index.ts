/**
 * Three-level cache placed BEFORE the LLM:
 *  L1 exact      : sha256(tenant + normalized text) -> extraction (n8n retries, forwarded duplicates, re-sent messages)
 *  L2 semantic   : cosine ≥ 0.93 on the request embedding, same client, human-validated extraction only.
 *                  Full reuse only if the numbers in both messages are identical; otherwise the cached
 *                  products are reused and quantities come from the rule parser ("L2-partial").
 *  L3 line       : normalized line text -> equivalence key, learned when a rep validates/corrects a match.
 * Prices and stock are NEVER cached: they are recomputed on every run.
 */
import { sql } from "../db/client";
import { normForCache, sha256 } from "../lib/normalize";
import { embedOne, toPgVector } from "../lib/embeddings";
import type { Extraction, ExtractedLine } from "../types";

export const L2_THRESHOLD = 0.93;
const numbers = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join("|");

export interface CacheHit { level: "L1" | "L2" | "L2-partial"; extraction: Extraction; similarity: number; cachedText: string; id: number }

export async function cacheKey(tenantId: string, text: string, attachment?: string | null) {
  const normalized = normForCache(`${text} ${attachment ?? ""}`);
  return { normalized, hash: await sha256(`${tenantId}::${normalized}`) };
}

export async function lookup(tenantId: string, clientId: string | null, text: string, attachment?: string | null): Promise<{ hit: CacheHit | null; embedding: number[]; hash: string; normalized: string }> {
  const { normalized, hash } = await cacheKey(tenantId, text, attachment);
  const l1 = await sql<{ id: number; extraction: Extraction; normalized_text: string }[]>`
    select id, extraction, normalized_text from extraction_cache where tenant_id = ${tenantId} and text_hash = ${hash}`;
  const embedding = await embedOne(normalized, "query");
  if (l1.length) {
    await sql`update extraction_cache set hits = hits + 1 where id = ${l1[0].id}`;
    return { hit: { level: "L1", extraction: l1[0].extraction, similarity: 1, cachedText: l1[0].normalized_text, id: l1[0].id }, embedding, hash, normalized };
  }
  const near = await sql<{ id: number; extraction: Extraction; normalized_text: string; sim: number }[]>`
    select id, extraction, normalized_text, 1 - (embedding <=> ${toPgVector(embedding)}::vector) as sim
    from extraction_cache
    where tenant_id = ${tenantId} and validated and client_id is not distinct from ${clientId}
    order by embedding <=> ${toPgVector(embedding)}::vector limit 1`;
  const n = near[0];
  if (n && Number(n.sim) >= L2_THRESHOLD) {
    await sql`update extraction_cache set hits = hits + 1 where id = ${n.id}`;
    const level = numbers(n.normalized_text) === numbers(normalized) ? "L2" : "L2-partial";
    return { hit: { level, extraction: n.extraction, similarity: Number(n.sim), cachedText: n.normalized_text, id: n.id }, embedding, hash, normalized };
  }
  return { hit: null, embedding, hash, normalized };
}

export async function store(args: { tenantId: string; clientId: string | null; hash: string; normalized: string; embedding: number[]; extraction: Extraction; validated: boolean }) {
  await sql`
    insert into extraction_cache (tenant_id, text_hash, client_id, normalized_text, embedding, extraction, validated)
    values (${args.tenantId}, ${args.hash}, ${args.clientId}, ${args.normalized}, ${toPgVector(args.embedding)}::vector, ${JSON.stringify(args.extraction)}::jsonb, ${args.validated})
    on conflict (tenant_id, text_hash) do update set extraction = excluded.extraction, validated = extraction_cache.validated or excluded.validated`;
}

/**
 * Line key = normalized fragment WITHOUT quantities + the parsed attributes. The attributes matter:
 * one fragment can produce several lines ("M12x60 et M12x80", "écrous et rondelles assortis").
 */
export const lineKey = (l: Pick<ExtractedLine, "raw" | "subfamily" | "diameter" | "length" | "material">) =>
  [normForCache(l.raw).replace(/\b\d+\s*(boites?|bt|pieces?|pcs|cartouches?)\b/g, "").replace(/\s+/g, " ").trim(), l.subfamily ?? "", l.diameter ?? "", l.length ?? "", l.material ?? ""].join("|");

export async function lineLookup(tenantId: string, l: ExtractedLine): Promise<string | null> {
  const k = lineKey(l);
  const r = await sql<{ equivalence_key: string }[]>`select equivalence_key from line_cache where tenant_id = ${tenantId} and line_key = ${k}`;
  if (r.length) await sql`update line_cache set hits = hits + 1 where tenant_id = ${tenantId} and line_key = ${k}`;
  return r[0]?.equivalence_key ?? null;
}

export async function lineStore(tenantId: string, l: ExtractedLine, equivalenceKey: string) {
  await sql`insert into line_cache (tenant_id, line_key, equivalence_key) values (${tenantId}, ${lineKey(l)}, ${equivalenceKey})
            on conflict (tenant_id, line_key) do update set equivalence_key = excluded.equivalence_key`;
}
