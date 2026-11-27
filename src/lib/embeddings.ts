/**
 * Local multilingual embeddings (transformers.js, ONNX, CPU). No data leaves the service and no per-call cost.
 * e5 models expect "query: " / "passage: " prefixes.
 */
type Extractor = (texts: string[], opts: { pooling: "mean"; normalize: boolean }) => Promise<{ tolist(): number[][] }>;
const g = globalThis as unknown as { __embedder?: Promise<Extractor> };

async function getExtractor(): Promise<Extractor> {
  if (!g.__embedder) {
    g.__embedder = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      if (process.env.TRANSFORMERS_CACHE) env.cacheDir = process.env.TRANSFORMERS_CACHE;
      return (await pipeline("feature-extraction", "Xenova/multilingual-e5-small", { dtype: "fp32" })) as unknown as Extractor;
    })();
  }
  return g.__embedder;
}

export async function embed(texts: string[], kind: "query" | "passage"): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ex = await getExtractor();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 32) {
    const batch = texts.slice(i, i + 32).map((t) => `${kind}: ${t}`);
    const res = await ex(batch, { pooling: "mean", normalize: true });
    out.push(...res.tolist());
  }
  return out;
}

export async function embedOne(text: string, kind: "query" | "passage" = "query"): Promise<number[]> {
  return (await embed([text], kind))[0];
}

export const toPgVector = (v: number[]) => `[${v.map((x) => x.toFixed(6)).join(",")}]`;
