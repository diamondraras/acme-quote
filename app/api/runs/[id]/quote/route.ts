import { NextResponse } from "next/server";
import { sql } from "@/src/db/client";
import { requireKey } from "@/src/api";
export const dynamic = "force-dynamic";

/** Final quote for the sales rep to forward (text + SAP-ready JSON for the integrator). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireKey(req); if (denied) return denied;
  const id = (await params).id;
  const [run] = await sql`select status, result from runs where id = ${id}`;
  if (!run) return NextResponse.json({ error: "not found" }, { status: 404 });
  const [quote] = await sql`select quote_no, payload, total_ht, margin, valid_until from quotes where run_id = ${id} order by id desc limit 1`;
  const r = run.result as { draft?: { subject: string; clientText: string; repSummary: string } };
  return NextResponse.json({ status: run.status, subject: r?.draft?.subject, clientText: r?.draft?.clientText, repSummary: r?.draft?.repSummary,
    quoteNo: quote?.quote_no ?? null, sapPayload: quote?.payload ?? null, totalHt: quote?.total_ht ?? null });
}
