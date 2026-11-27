import { NextResponse } from "next/server";
import { env } from "./env";

export function requireKey(req: Request): NextResponse | null {
  if (!env.serviceApiKey) return null;
  if (req.headers.get("x-api-key") === env.serviceApiKey) return null;
  return NextResponse.json({ error: "invalid x-api-key" }, { status: 401 });
}
export const err = (e: unknown, status = 500) => NextResponse.json({ error: String((e as Error)?.message ?? e) }, { status });
