/**
 * List prices in USD per million tokens (Anthropic API, 2026-11). Cache reads are billed at 10 % of the
 * input price and cache writes at 125 %. Used for cost tracking only; the invoice remains the reference.
 */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.10, output: 0.50 },
  "claude-sonnet-5-5": { input: 2.0, output: 10.0 },
  "claude-opus-5-5": { input: 4.0, output: 20.0 },
};

export function costUsd(model: string, u: { inputTokens: number; outputTokens: number; cacheReadTokens?: number; cacheWriteTokens?: number }): number {
  const p = PRICES[model] ?? PRICES["claude-sonnet-5-5"];
  const m = 1_000_000;
  return (u.inputTokens * p.input + (u.cacheReadTokens ?? 0) * p.input * 0.1 + (u.cacheWriteTokens ?? 0) * p.input * 1.25 + u.outputTokens * p.output) / m;
}
