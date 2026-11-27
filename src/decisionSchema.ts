import { z } from "zod";
const numMap = z.record(z.string(), z.coerce.number()).optional();
export const DecisionBody = z.object({
  action: z.enum(["approve", "modify", "reject"]),
  by: z.string().default("inconnu"),
  comment: z.string().optional(),
  marginOverrides: numMap, qtyOverrides: numMap,
  sapRefOverrides: z.record(z.string(), z.string()).optional(),
});
export function toDecision(b: z.infer<typeof DecisionBody>, role: "rep" | "manager") {
  const conv = (m?: Record<string, number>) => (m ? Object.fromEntries(Object.entries(m).map(([k, v]) => [Number(k), v])) : undefined);
  return { ...b, role, marginOverrides: conv(b.marginOverrides), qtyOverrides: conv(b.qtyOverrides),
    sapRefOverrides: b.sapRefOverrides ? Object.fromEntries(Object.entries(b.sapRefOverrides).map(([k, v]) => [Number(k), v])) : undefined };
}
