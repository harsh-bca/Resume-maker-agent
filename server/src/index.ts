import { createApp } from "./app";
import { cfg } from "./config";
import { migrate } from "./db";

async function main() {
  if (!cfg.databaseUrl) {
    console.error("DATABASE_URL is not set. See .env.example.");
    process.exit(1);
  }
  await migrate();
  createApp().listen(cfg.port, () => {
    console.log(`ApplyAI listening on :${cfg.port}`);
    if (!cfg.llmApiKey) console.warn("Warning: LLM_API_KEY is not set, agents will return an error until you add it.");
  });
}

main().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
