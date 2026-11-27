import "dotenv/config";

export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  /** the SDK also resolves ANTHROPIC_AUTH_TOKEN / `ant auth login` profiles on its own */
  anthropicAuthToken: process.env.ANTHROPIC_AUTH_TOKEN || "",
  modelFast: process.env.LLM_MODEL_FAST || "claude-haiku-5-5",
  modelStrong: process.env.LLM_MODEL_STRONG || "claude-sonnet-5-5",
  serviceApiKey: process.env.SERVICE_API_KEY || "",
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, ""),
  defaultTenant: process.env.DEFAULT_TENANT || "acme",
  /** LLM_DISABLED=1 forces rules-only mode (used by eval to measure the no-LLM baseline) */
  llmDisabled: process.env.LLM_DISABLED === "1",
};
