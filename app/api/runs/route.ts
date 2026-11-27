import { NextResponse } from "next/server";
import { z } from "zod";
import { startRun } from "@/src/graph/runner";
import { requireKey, err } from "@/src/api";
import { sql } from "@/src/db/client";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const Body = z.object({
  tenantId: z.string().optional(),
  channel: z.string().default("webhook"),
  sender: z.string().nullish(),
  text: z.string().min(1),
  attachment: z.string().nullish(),
  receivedAt: z.string().nullish(),
  externalId: z.string().nullish(),
  repHint: z.string().nullish(),
  n8nResumeUrl: z.string().nullish(),
  n8nExecutionId: z.string().nullish(),
});

/** Called by n8n for every incoming request, whatever the channel. Runs the graph until the first human checkpoint. */
export async function POST(req: Request) {
  const denied = requireKey(req); if (denied) return denied;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return err(parsed.error.message, 400);
  const b = parsed.data;
  try {
    const summary = await startRun({
      tenantId: b.tenantId,
      input: { channel: b.channel, sender: b.sender ?? null, text: b.text, attachment: b.attachment ?? null,
        receivedAt: b.receivedAt ? new Date(b.receivedAt).toISOString() : new Date().toISOString(), externalId: b.externalId ?? null, repHint: b.repHint ?? null },
      n8nResumeUrl: b.n8nResumeUrl, n8nExecutionId: b.n8nExecutionId,
    });
    return NextResponse.json(summary, { status: summary.status === "error" ? 500 : 200 });
  } catch (e) { return err(e); }
}

export async function GET(req: Request) {
  const denied = requireKey(req); if (denied) return denied;
  const ext = new URL(req.url).searchParams.get("externalId");
  const rows = await sql`select id, external_id, channel, sender, status, total_ht, margin, needs_manager, llm_calls, llm_cost_usd, cache_level,
      n8n_execution_id, n8n_resume_url is not null as has_resume_url, created_at
    from runs where ${ext ? sql`external_id = ${ext}` : sql`true`} order by created_at desc limit 100`;
  return NextResponse.json(rows);
}
