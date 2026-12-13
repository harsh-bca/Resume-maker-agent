import pg from "pg";
import { cfg } from "./config";

export const pool = new pg.Pool({
  connectionString: cfg.databaseUrl,
  ssl: cfg.databaseSsl ? { rejectUnauthorized: false } : undefined,
  max: 5,
});

// Serverless Postgres (e.g. Neon) suspends when idle and the first query can fail.
const RETRYABLE =
  /endpoint has been disabled|Connection terminated|ECONNRESET|ETIMEDOUT|terminating connection|starting up|timeout exceeded when trying to connect/i;

export async function withRetry<T>(fn: () => Promise<T>, attempts = 3, baseMs = cfg.dbRetryMs): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (i < attempts - 1 && RETRYABLE.test(msg)) {
        await new Promise((r) => setTimeout(r, (i + 1) * baseMs)); // 3s, 6s, 9s
        continue;
      }
      throw err;
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function query<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await withRetry(() => pool.query(text, params));
  return res.rows as T[];
}

export async function migrate() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS profile (
       id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
       full_name TEXT NOT NULL DEFAULT '',
       city TEXT NOT NULL DEFAULT '',
       phone TEXT NOT NULL DEFAULT '',
       email TEXT NOT NULL DEFAULT '',
       linkedin TEXT NOT NULL DEFAULT '',
       portfolio TEXT NOT NULL DEFAULT '',
       master_resume TEXT NOT NULL DEFAULT '',
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
    `CREATE TABLE IF NOT EXISTS resumes (
       id SERIAL PRIMARY KEY,
       job_title TEXT NOT NULL,
       company TEXT,
       version INT NOT NULL DEFAULT 1,
       content TEXT NOT NULL,
       report TEXT,
       keywords JSONB,
       jd_text TEXT,
       ats_before INT,
       ats_after INT,
       match_score INT,
       tags TEXT[] NOT NULL DEFAULT '{}',
       notes TEXT,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
    `CREATE TABLE IF NOT EXISTS jobs (
       id SERIAL PRIMARY KEY,
       job_title TEXT NOT NULL,
       company TEXT,
       job_link TEXT,
       jd_text TEXT NOT NULL,
       tailored_resume TEXT,
       cover_letter TEXT,
       hr_email TEXT,
       interview_sim TEXT,
       ats_score INT,
       match_score INT,
       status TEXT NOT NULL DEFAULT 'saved',
       follow_up_date DATE,
       notes TEXT,
       resume_id INT REFERENCES resumes(id) ON DELETE SET NULL,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
    `CREATE INDEX IF NOT EXISTS resumes_title_idx ON resumes (lower(job_title))`,
    `INSERT INTO profile (id) VALUES (1) ON CONFLICT DO NOTHING`,
  ];
  for (const s of statements) await query(s);
}

export function camel<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
  return out;
}
