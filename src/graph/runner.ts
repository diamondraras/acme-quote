/**
 * Run lifecycle: start (runs until the first human interrupt) and resume (after a rep / manager decision).
 * The service is the single source of truth for HITL; when a decision arrives (web UI or n8n form)
 * it resumes LangGraph, then wakes the n8n execution waiting on its Wait node (resumeUrl).
 */
import { randomUUID } from "node:crypto";
import { Command } from "@langchain/langgraph";
import { getGraph } from "./graph";
import type { RunInput, State } from "./state";
import type { Decision } from "../types";
import { sql } from "../db/client";
import * as cache from "../cache";
import { env } from "../env";

export interface RunSummary {
  runId: string; status: string; client: string | null; rep: { code: string; name: string; email: string | null } | null;
  totalHt: number | null; margin: number | null; needsManager: boolean; managerReasons: string[];
  needsClarification: boolean; clarificationReasons: string[]; llmCalls: number; llmCostUsd: number; cacheLevel: string; extractionSource: string;
  reviewUrl: string; subject: string | null; clientText: string | null; repSummary: string | null; error?: string;
}

const cfg = (runId: string) => ({ configurable: { thread_id: runId } });

async function snapshotStatus(runId: string): Promise<{ state: State; status: string }> {
  const graph = await getGraph();
  const snap = await graph.getState(cfg(runId));
  const st = snap.values as State;
  let status = st.status;
  if (snap.next.includes("human_review")) status = "awaiting_review";
  else if (snap.next.includes("manager_review")) status = "awaiting_manager";
  return { state: st, status };
}

async function persist(runId: string, st: State, status: string, error?: string) {
  const result = { ...st, input: undefined };
  await sql`update runs set status = ${status}, client_id = ${st.client?.id ?? null}, rep_code = ${st.rep?.code ?? null},
      total_ht = ${st.priced?.totalHt ?? null}, margin = ${st.priced?.margin ?? null},
      needs_manager = ${st.flags?.needsManager ?? false}, needs_clarification = ${st.flags?.needsClarification ?? false},
      llm_calls = ${st.llm?.calls ?? 0}, llm_cost_usd = ${st.llm?.costUsd ?? 0}, cache_level = ${st.cache?.level ?? "none"},
      result = ${JSON.stringify(JSON.parse(JSON.stringify(result)))}::jsonb, decision = ${JSON.stringify(JSON.parse(JSON.stringify({ rep: st.decision, manager: st.managerDecision })))}::jsonb,
      error = ${error ?? null}, updated_at = now()
    where id = ${runId}`;
}

export function summarize(runId: string, st: State, status: string, error?: string): RunSummary {
  return {
    runId, status, client: st.client?.name ?? null,
    rep: st.rep ? { code: st.rep.code, name: st.rep.name, email: st.rep.email } : null,
    totalHt: st.priced?.totalHt ?? null, margin: st.priced?.margin ?? null,
    needsManager: st.flags?.needsManager ?? false, managerReasons: st.flags?.managerReasons ?? [],
    needsClarification: st.flags?.needsClarification ?? false, clarificationReasons: st.flags?.clarificationReasons ?? [],
    llmCalls: st.llm?.calls ?? 0, llmCostUsd: st.llm?.costUsd ?? 0, cacheLevel: st.cache?.level ?? "none", extractionSource: st.extractionSource,
    reviewUrl: `${env.publicBaseUrl}/runs/${runId}`, subject: st.draft?.subject ?? null,
    clientText: st.draft?.clientText ?? null, repSummary: st.draft?.repSummary ?? null, error,
  };
}

export async function startRun(args: { tenantId?: string; input: RunInput; n8nResumeUrl?: string | null; n8nExecutionId?: string | null }): Promise<RunSummary> {
  const tenantId = args.tenantId ?? env.defaultTenant;
  const runId = randomUUID();
  await sql`insert into runs (id, tenant_id, external_id, channel, sender, raw_text, status, n8n_resume_url, n8n_execution_id)
            values (${runId}, ${tenantId}, ${args.input.externalId}, ${args.input.channel}, ${args.input.sender}, ${args.input.text}, 'running',
                    ${args.n8nResumeUrl ?? null}, ${args.n8nExecutionId ?? null})`;
  const graph = await getGraph();
  try {
    await graph.invoke({ tenantId, runId, input: args.input }, cfg(runId));
  } catch (e) {
    const { state } = await snapshotStatus(runId).catch(() => ({ state: {} as State }));
    await persist(runId, state, "error", String((e as Error).message));
    return summarize(runId, state, "error", String((e as Error).message));
  }
  const { state, status } = await snapshotStatus(runId);
  await persist(runId, state, status);
  // exact-duplicate protection (n8n retries, same message forwarded twice) even before human validation
  if (state.cache && state.cache.level === "none" && state.extraction) {
    const { embedOne } = await import("../lib/embeddings");
    await cache.store({ tenantId, clientId: state.client?.id ?? null, hash: state.cache.hash, normalized: state.cache.normalized, embedding: await embedOne(state.cache.normalized, "query"), extraction: state.extraction, validated: false });
  }
  return summarize(runId, state, status);
}

export async function resumeRun(runId: string, decision: Decision, opts: { notifyN8n?: boolean } = {}): Promise<RunSummary> {
  const before = await snapshotStatus(runId);
  const expected = decision.role === "manager" ? "awaiting_manager" : "awaiting_review";
  if (before.status !== expected) throw new Error(`run ${runId} is ${before.status}, cannot accept a ${decision.role} decision`);
  const graph = await getGraph();
  try {
    await graph.invoke(new Command({ resume: decision }), cfg(runId));
  } catch (e) {
    await persist(runId, before.state, "error", String((e as Error).message));
    throw e;
  }
  const { state, status } = await snapshotStatus(runId);
  await persist(runId, state, status);
  const summary = summarize(runId, state, status);

  // Wake up the n8n execution waiting on "Attente validation commercial" (Wait node, resume on webhook call)
  if (opts.notifyN8n !== false && decision.role === "rep" && status !== "awaiting_review") {
    const [row] = await sql<{ n8n_resume_url: string | null }[]>`select n8n_resume_url from runs where id = ${runId}`;
    if (row?.n8n_resume_url) {
      try {
        const r = await fetch(row.n8n_resume_url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...summary, decision }) });
        if (!r.ok) console.error(`n8n resume failed ${r.status}: ${await r.text()}`);
      } catch (e) { console.error("n8n resume error", e); }
    }
  }
  return summary;
}

export interface StepRow { seq: number; node: string; status: string; input: unknown; output: unknown; ms: number; llmTokens: number; note: string | null; createdAt: Date }

export async function getRun(runId: string) {
  const [run] = await sql`select * from runs where id = ${runId}`;
  if (!run) return null;
  const steps = await sql<StepRow[]>`select seq, node, status, input, output, ms, llm_tokens as "llmTokens", note, created_at as "createdAt" from run_steps where run_id = ${runId} order by seq`;
  return { run, steps };
}
