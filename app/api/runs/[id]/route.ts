import { NextResponse } from "next/server";
import { getRun } from "@/src/graph/runner";
import { requireKey } from "@/src/api";
export const dynamic = "force-dynamic";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireKey(req); if (denied) return denied;
  const r = await getRun((await params).id);
  return r ? NextResponse.json(r) : NextResponse.json({ error: "not found" }, { status: 404 });
}
