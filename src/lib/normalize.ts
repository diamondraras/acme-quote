/** Lowercase, strip accents, collapse whitespace. */
export function norm(s: string): string {
  return s
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalization used for cache keys: also removes greetings/signatures noise and punctuation. */
export function normForCache(s: string): string {
  return norm(s)
    .replace(/\b(bonjour|bjr|salut|hello|merci|cordialement|svp|stp|s il vous plait)\b/g, " ")
    .replace(/[^a-z0-9.,x ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function sha256(s: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(s).digest("hex");
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const pct = (n: number) => `${(n * 100).toFixed(1)} %`;
