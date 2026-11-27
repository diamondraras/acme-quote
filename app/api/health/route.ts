import { NextResponse } from "next/server";
import { sql } from "@/src/db/client";
export const dynamic = "force-dynamic";
export async function GET() {
  const [{ n }] = await sql`select count(*)::int n from catalog_items`;
  return NextResponse.json({ ok: true, catalogItems: n });
}
