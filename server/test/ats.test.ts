import { test } from "node:test";
import assert from "node:assert/strict";
import { computeScores, extractResume, normalizeKeywords, parseAnalysis, splitJson } from "../src/ats";
import { parseLines } from "../src/exporter";

const kw = (status: string, n: number) => Array.from({ length: n }, (_, i) => ({ term: `${status}-${i}`, bucket: "A", status }));

test("computeScores counts keywords and rounds DOWN", () => {
  const keywords = normalizeKeywords([...kw("EXACT", 7), ...kw("ADDABLE", 6), ...kw("PARTIAL", 3), ...kw("MISSING", 7)]); // 23
  const s = computeScores(keywords)!;
  assert.equal(s.total, 23);
  assert.equal(s.before, 30); // 7/23 = 30.43
  assert.equal(s.after, 56); // 13/23 = 56.52 -> floor, not 57
  assert.equal(s.missing, 7);
});

test("computeScores returns null with no keywords", () => {
  assert.equal(computeScores([]), null);
});

test("normalizeKeywords drops invalid entries and duplicates", () => {
  const out = normalizeKeywords([
    { term: "SQL", status: "exact", bucket: "a" },
    { term: "sql", status: "MISSING" },
    { term: "", status: "EXACT" },
    { term: "Excel", status: "MAYBE" },
    null,
  ]);
  assert.deepEqual(out, [{ term: "SQL", status: "EXACT", bucket: "A" }]);
});

const SAMPLE = `TAILORED RESUME FOR DATA ANALYST AT ACME
Prepared: 9 December 2026

ANALYSIS REPORT
ATS score before: 30%

RESUME
────────────
JANE DOE
Delhi | jane@example.com

SUMMARY
Data Analyst specializing in Microsoft Power BI dashboards and SQL automation for cross-functional teams.

WORK EXPERIENCE
• Built 3 KPI dashboards in Microsoft Power BI, improving compliance by 7%
────────────

INTERVIEW PREP
1. Walk me through your dashboards
<<<ATS_JSON
{"jobTitle":"Data Analyst","company":"Acme","matchScore":71.6,"keywords":[{"term":"SQL","bucket":"A","status":"EXACT"},{"term":"Tableau","bucket":"A","status":"MISSING"}]}
ATS_JSON>>>`;

test("extractResume returns only the resume section without separators", () => {
  const { body } = splitJson(SAMPLE);
  const r = extractResume(body)!;
  assert.ok(r.startsWith("JANE DOE"));
  assert.ok(r.endsWith("7%"));
  assert.ok(!r.includes("INTERVIEW PREP"));
  assert.ok(!r.includes("───"));
});

test("parseAnalysis ties it together", () => {
  const a = parseAnalysis(SAMPLE);
  assert.equal(a.jobTitle, "Data Analyst");
  assert.equal(a.company, "Acme");
  assert.equal(a.matchScore, 72);
  assert.equal(a.scores?.before, 50);
  assert.equal(a.scores?.after, 50);
  assert.ok(a.resume?.startsWith("JANE DOE"));
});

test("parseAnalysis tolerates a missing or broken JSON block", () => {
  const a = parseAnalysis(SAMPLE.replace("ATS_JSON>>>", "").replace('"keywords"', "keywords"));
  assert.equal(a.keywords.length, 0);
  assert.equal(a.scores, null);
  assert.ok(a.resume);
});

test("exporter parseLines recognises name, headings and bullets", () => {
  const lines = parseLines("JANE DOE\nDelhi | a@b.c\n\nSUMMARY\nText here\n• Did a thing", "resume");
  assert.deepEqual(lines.map((l) => l.type), ["name", "text", "blank", "heading", "text", "bullet"]);
});
