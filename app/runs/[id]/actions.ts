"use server";
import { revalidatePath } from "next/cache";
import { resumeRun } from "@/src/graph/runner";
import type { Decision } from "@/src/types";

/** Decision taken in the web UI. Same path as the n8n form: resume LangGraph, then wake the n8n execution. */
export async function decide(runId: string, decision: Decision): Promise<{ ok: boolean; error?: string; status?: string }> {
  try {
    const s = await resumeRun(runId, { ...decision, at: new Date().toISOString() }, { notifyN8n: decision.role === "rep" });
    revalidatePath(`/runs/${runId}`);
    return { ok: true, status: s.status };
  } catch (e) { return { ok: false, error: String((e as Error).message) }; }
}
