import type { Keyword } from "../api";

const SENTINEL = "<<<ATS_JSON";

/** Hide the machine-readable block (and a partially streamed marker) from the displayed output. */
export function stripAtsJson(text: string): string {
  const i = text.indexOf(SENTINEL);
  if (i >= 0) return text.slice(0, i).trimEnd();
  for (let k = SENTINEL.length - 1; k > 0; k--) {
    if (text.endsWith(SENTINEL.slice(0, k))) return text.slice(0, -k);
  }
  return text;
}

export const wordCount = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface Segment { text: string; status?: "EXACT" | "ADDABLE" }

/** Split text into plain and keyword segments (only keywords actually present in the resume). */
export function highlightSegments(text: string, keywords: Keyword[]): Segment[] {
  const found = keywords.filter((k) => k.status === "EXACT" || k.status === "ADDABLE");
  if (!found.length) return [{ text }];
  const byTerm = new Map(found.map((k) => [k.term.toLowerCase(), k.status as "EXACT" | "ADDABLE"]));
  const terms = [...byTerm.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const re = new RegExp(`(?<![A-Za-z0-9])(${terms.join("|")})(?![A-Za-z0-9])`, "gi");
  return text.split(re).map((part, i) => (i % 2 === 1 ? { text: part, status: byTerm.get(part.toLowerCase()) } : { text: part })).filter((s) => s.text);
}

export const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
