import type { Analysis, Keyword, KeywordStatus } from "../api";
import { highlightSegments } from "../lib/text";

function Ring({ value, label, tone }: { value: number | null; label: string; tone: string }) {
  const r = 30, c = 2 * Math.PI * r;
  const v = value ?? 0;
  return (
    <div className="flex items-center gap-3">
      <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`${label}: ${value ?? "no score"}${value !== null ? " percent" : ""}`}>
        <circle cx="38" cy="38" r={r} fill="none" stroke="var(--color-line)" strokeWidth="7" />
        <circle cx="38" cy="38" r={r} fill="none" stroke={tone} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform="rotate(-90 38 38)" />
        <text x="38" y="43" textAnchor="middle" fontFamily="var(--font-display)" fontSize="18" fontWeight="700" fill="var(--color-ink)">{value ?? "–"}</text>
      </svg>
      <span className="text-sm leading-tight text-muted">{label}</span>
    </div>
  );
}

export function ScoreRings({ meta }: { meta: Analysis }) {
  const s = meta.scores;
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-line px-4 py-4">
      <Ring value={s?.before ?? null} label={s ? `Before tailoring (${s.exact} of ${s.total} keywords)` : "Before tailoring"} tone="var(--color-muted)" />
      <Ring value={s?.after ?? null} label={s ? `After tailoring (${s.exact + s.addable} of ${s.total})` : "After tailoring"} tone="var(--color-accent)" />
      <Ring value={meta.matchScore} label="Overall match" tone="var(--color-addable)" />
    </div>
  );
}

const COLUMNS: { status: KeywordStatus; title: string; note: string; cls: string }[] = [
  { status: "EXACT", title: "Already there", note: "In your resume as written", cls: "bg-accent-soft text-accent-ink" },
  { status: "ADDABLE", title: "Added honestly", note: "You did it, now named like the JD", cls: "bg-addable-soft text-addable" },
  { status: "PARTIAL", title: "Skills only", note: "Related, shown as upskilling", cls: "bg-partial-soft text-partial" },
  { status: "MISSING", title: "Gaps", note: "Not in the resume, see interview prep", cls: "bg-missing-soft text-missing" },
];

export function KeywordLedger({ keywords }: { keywords: Keyword[] }) {
  if (!keywords.length) return null;
  return (
    <div className="grid gap-px border-b border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
      {COLUMNS.map((col) => {
        const items = keywords.filter((k) => k.status === col.status);
        return (
          <section key={col.status} className="bg-surface p-3">
            <h3 className="flex items-baseline justify-between text-sm font-semibold">{col.title}<span className="font-normal text-muted">{items.length}</span></h3>
            <p className="mb-2 text-xs text-muted">{col.note}</p>
            <div className="flex flex-wrap gap-1">
              {items.map((k) => <span key={k.term} className={`rounded px-1.5 py-0.5 text-xs ${col.cls}`}>{k.term}</span>)}
              {!items.length && <span className="text-xs text-muted">None</span>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function DocView({ text, keywords, highlight, streaming }: { text: string; keywords?: Keyword[]; highlight?: boolean; streaming?: boolean }) {
  const segs = highlight && keywords?.length ? highlightSegments(text, keywords) : [{ text }];
  return (
    <div className={`doc ${streaming ? "caret" : ""}`}>
      {segs.map((s, i) => (s.status ? <mark key={i} className={s.status === "EXACT" ? "kw-exact" : "kw-addable"}>{s.text}</mark> : <span key={i}>{s.text}</span>))}
    </div>
  );
}
