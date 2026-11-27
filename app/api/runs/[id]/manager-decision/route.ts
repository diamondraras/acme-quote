import { NextResponse } from "next/server";
import { resumeRun } from "@/src/graph/runner";
import { requireKey, err } from "@/src/api";
import { DecisionBody, toDecision } from "@/src/decisionSchema";
export const dynamic = "force-dynamic";

/** Marc's decision, posted by n8n after its native Gmail "send and wait" approval. n8n is the caller: no callback. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireKey(req); if (denied) return denied;
  const p = DecisionBody.safeParse(await req.json());
  if (!p.success) return err(p.error.message, 400);
  try { return NextResponse.json(await resumeRun((await params).id, toDecision(p.data, "manager"), { notifyN8n: false })); }
  catch (e) { return err(e, 409); }
}
