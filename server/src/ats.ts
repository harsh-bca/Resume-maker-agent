export type KeywordStatus = "EXACT" | "ADDABLE" | "PARTIAL" | "MISSING";
export interface Keyword {
  term: string;
  bucket: string;
  status: KeywordStatus;
}
export interface Scores {
  total: number;
  exact: number;
  addable: number;
  partial: number;
  missing: number;
  /** EXACT / total, rounded DOWN (never optimistic). */
  before: number;
  /** (EXACT + ADDABLE) / total, rounded DOWN. */
  after: number;
}
export interface Analysis {
  keywords: Keyword[];
  scores: Scores | null;
  matchScore: number | null;
  jobTitle: string | null;
  company: string | null;
  resume: string | null;
}

export const JSON_START = "<<<ATS_JSON";
export const JSON_END = "ATS_JSON>>>";
const STATUSES: KeywordStatus[] = ["EXACT", "ADDABLE", "PARTIAL", "MISSING"];

/** Split the model output into the human-readable part and the machine-readable JSON block. */
export function splitJson(text: string): { body: string; json: unknown | null } {
  const start = text.indexOf(JSON_START);
  if (start >= 0) {
    const end = text.indexOf(JSON_END, start);
    const raw = text.slice(start + JSON_START.length, end >= 0 ? end : undefined).trim();
    return { body: text.slice(0, start).trimEnd(), json: safeParse(raw) };
  }
  // Fallback: a trailing fenced ```json block.
  const fence = text.match(/```json\s*([\s\S]*?)```\s*$/);
  if (fence && fence.index !== undefined) return { body: text.slice(0, fence.index).trimEnd(), json: safeParse(fence[1]) };
  return { body: text, json: null };
}

function safeParse(raw: string): unknown | null {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function normalizeKeywords(input: unknown): Keyword[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: Keyword[] = [];
  for (const k of input) {
    if (!k || typeof k !== "object") continue;
    const rec = k as Record<string, unknown>;
    const term = typeof rec.term === "string" ? rec.term.trim() : "";
    const status = String(rec.status ?? "").toUpperCase() as KeywordStatus;
    if (!term || !STATUSES.includes(status)) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ term, status, bucket: typeof rec.bucket === "string" ? rec.bucket.trim().toUpperCase().slice(0, 1) : "" });
  }
  return out;
}

/** Scores come from counting keywords here, never from the model's own arithmetic. */
export function computeScores(keywords: Keyword[]): Scores | null {
  const total = keywords.length;
  if (total === 0) return null;
  const count = (s: KeywordStatus) => keywords.filter((k) => k.status === s).length;
  const exact = count("EXACT");
  const addable = count("ADDABLE");
  return {
    total,
    exact,
    addable,
    partial: count("PARTIAL"),
    missing: count("MISSING"),
    before: Math.floor((exact / total) * 100),
    after: Math.floor(((exact + addable) / total) * 100),
  };
}

const isSeparator = (l: string) => /^[\s─━═\-=_*~]{3,}$/.test(l);
const isMark = (l: string, name: string) => l.replace(/[^A-Za-z ]/g, "").trim().toUpperCase() === name;

/** Pull just the resume out of the full Agent 1 output. */
export function extractResume(body: string): string | null {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((l) => isMark(l, "RESUME"));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && isMark(l, "INTERVIEW PREP"));
  if (end < 0) end = lines.length;
  const section = lines.slice(start + 1, end);
  while (section.length && (!section[0].trim() || isSeparator(section[0].trim()))) section.shift();
  while (section.length && (!section[section.length - 1].trim() || isSeparator(section[section.length - 1].trim()))) section.pop();
  const text = section.join("\n").trim();
  return text.length > 40 ? text : null;
}

const clampInt = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
};

export function parseAnalysis(fullText: string): Analysis {
  const { body, json } = splitJson(fullText);
  const rec = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const keywords = normalizeKeywords(rec.keywords);
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    keywords,
    scores: computeScores(keywords),
    matchScore: clampInt(rec.matchScore),
    jobTitle: str(rec.jobTitle),
    company: str(rec.company),
    resume: extractResume(body),
  };
}
