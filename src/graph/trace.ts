import { isGraphInterrupt } from "@langchain/langgraph";
import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import { sql } from "../db/client";
import type { State } from "./state";
import type { NodeResult } from "./nodes";

/** Fields each node reads — what the UI shows as the node "input". */
export const NODE_READS: Record<string, (keyof State)[]> = {
  ingest_normalize: ["input"],
  cache_lookup: ["input", "client"],
  parse_rules: ["input", "cache"],
  extract_llm: ["input", "client", "extraction", "ruleConfidence"],
  resolve_history: ["client", "extraction"],
  catalog_rag: ["extraction", "historyHints"],
  select_supplier: ["lines", "client", "extraction"],
  pricing: ["lines", "client", "extraction", "decision"],
  policy_route: ["priced", "extraction"],
  draft_quote: ["priced", "flags", "extraction", "client", "rep"],
  human_review: ["draft", "flags", "priced"],
  manager_review: ["flags", "priced", "decision"],
  finalize: ["priced", "decision", "managerDecision", "draft"],
};

const pick = (s: State, keys: (keyof State)[]) => Object.fromEntries(keys.map((k) => [k, s[k]]));
const clean = (o: unknown) => JSON.parse(JSON.stringify(o ?? null, (_k, v) => (Array.isArray(v) && v.length > 50 && typeof v[0] === "number" ? `[vector ${v.length}]` : v)));

async function record(runId: string, node: string, status: string, input: unknown, output: unknown, ms: number, note?: string, tokens = 0) {
  await sql`insert into run_steps (run_id, seq, node, status, input, output, ms, llm_tokens, note)
    values (${runId}, (select coalesce(max(seq), 0) + 1 from run_steps where run_id = ${runId}), ${node}, ${status},
            ${JSON.stringify(clean(input))}::jsonb, ${JSON.stringify(clean(output))}::jsonb, ${ms}, ${tokens}, ${note ?? null})`;
}

export function traced(name: string, fn: (s: State, c?: LangGraphRunnableConfig) => Promise<NodeResult>) {
  return async (s: State, config?: LangGraphRunnableConfig) => {
    const t0 = Date.now();
    const input = pick(s, NODE_READS[name] ?? []);
    try {
      const res = await fn(s, config);
      const { __meta, ...update } = res;
      await record(s.runId, name, __meta?.status ?? "ok", input, update, Date.now() - t0, __meta?.note, __meta?.tokens ?? 0);
      return update;
    } catch (e) {
      if (isGraphInterrupt(e)) {
        await record(s.runId, name, "interrupted", input, { waitingFor: name === "manager_review" ? "Marc (dirigeant)" : "commercial" }, Date.now() - t0, "en attente de validation humaine");
      } else {
        await record(s.runId, name, "error", input, { error: String((e as Error).message ?? e) }, Date.now() - t0, String((e as Error).message ?? e));
      }
      throw e;
    }
  };
}
