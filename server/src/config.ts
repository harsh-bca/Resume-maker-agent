// Load .env for local development (Node 20.12+). In production the host injects real env vars.
try { process.loadEnvFile(".env"); } catch { /* no .env file, that is fine */ }

const env = process.env;

// Values pasted into hosting dashboards often carry stray spaces, line breaks or quotes.
const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["'`]+|["'`]+$/g, "").trim();

function list(v: string | undefined, fallback: string[]): string[] {
  const items = (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return items.length ? items : fallback;
}

export const cfg = {
  port: Number(env.PORT) || 8080,
  databaseUrl: env.DATABASE_URL ?? "",
  databaseSsl: env.DATABASE_SSL === "true",
  dbRetryMs: Number(env.DB_RETRY_MS) || 3000,
  // Any OpenAI-compatible chat-completions API. Defaults to Groq.
  llmBaseUrl: (clean(env.LLM_BASE_URL) || "https://api.groq.com/openai/v1").replace(/\/$/, ""),
  llmApiKey: clean(env.LLM_API_KEY) || clean(env.GROQ_API_KEY),
  // Fallback chain, tried in order. Check your provider's live model list;
  // deprecated IDs return 404.
  llmModels: list(env.LLM_MODELS, ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile"]),
  llmTimeoutMs: Number(env.LLM_TIMEOUT_MS) || 120000,
  appPassword: env.APP_PASSWORD ?? "",
  sessionSecret: env.SESSION_SECRET ?? "",
  maxJdChars: 12000,
  maxResumeChars: 10000,
};
