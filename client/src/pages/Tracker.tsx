import { Check, ChevronDown, ChevronUp, Copy, ExternalLink, FileDown, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { api, downloadExport, type DocKind, type Job, type Stats, type Status } from "../api";
import { Btn, Empty, PageHeader, Spinner, inputCls } from "../components/ui";
import { copyRich } from "../lib/clipboard";
import { formatDate } from "../lib/text";
import { useStore } from "../store";

const STATUSES: { v: Status; label: string }[] = [
  { v: "saved", label: "Saved" }, { v: "applied", label: "Applied" }, { v: "interview", label: "Interview" }, { v: "offer", label: "Offer" }, { v: "rejected", label: "Rejected" },
];
const STATUS_CLS: Record<Status, string> = {
  saved: "bg-ink/5 text-muted", applied: "bg-addable-soft text-addable", interview: "bg-partial-soft text-partial", offer: "bg-accent-soft text-accent-ink", rejected: "bg-missing-soft text-missing",
};
const today = () => new Date().toISOString().slice(0, 10);

export default function Tracker() {
  const s = useStore();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [filter, setFilter] = useState<Status | "all">("all");
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [j, st] = await Promise.all([api<Job[]>("/jobs"), api<Stats>("/jobs/stats")]);
      setJobs(j); setStats(st);
    } catch (e) { s.notify(e instanceof Error ? e.message : "Could not load the tracker.", "error"); setJobs([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  async function patch(id: number, body: Record<string, unknown>) {
    try { await api(`/jobs/${id}`, { method: "PATCH", body }); load(); }
    catch (e) { s.notify(e instanceof Error ? e.message : "Could not update.", "error"); }
  }
  async function remove(id: number) {
    try { await api(`/jobs/${id}`, { method: "DELETE" }); load(); } catch (e) { s.notify(e instanceof Error ? e.message : "Could not delete.", "error"); }
  }

  const shown = (jobs ?? []).filter((j) => filter === "all" || j.status === filter);
  const stat = (label: string, value: string | number) => (
    <div className="rounded-lg border border-line bg-surface px-4 py-3"><div className="text-xs text-muted">{label}</div><div className="font-display text-2xl font-bold">{value}</div></div>
  );

  return (
    <div className="mx-auto max-w-5xl p-5 md:p-8">
      <PageHeader title="Application tracker" />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {stat("Applications", stats?.total ?? 0)}
        {stat("Average ATS score", stats?.avgAtsScore != null ? `${Math.round(stats.avgAtsScore)}%` : "None yet")}
        {stat("Average match", stats?.avgMatchScore != null ? `${Math.round(stats.avgMatchScore)}%` : "None yet")}
        {stat("Follow-ups overdue", stats?.overdueFollowUps ?? 0)}
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {([{ v: "all", label: "All" }, ...STATUSES] as { v: Status | "all"; label: string }[]).map((f) => (
          <button key={f.v} onClick={() => setFilter(f.v)} aria-pressed={filter === f.v} className={`rounded-full border px-3 py-1 text-sm ${filter === f.v ? "border-accent bg-accent-soft text-accent-ink" : "border-line bg-surface text-muted hover:text-ink"}`}>
            {f.label}{f.v !== "all" && stats?.byStatus[f.v] ? ` ${stats.byStatus[f.v]}` : ""}
          </button>
        ))}
      </div>

      {jobs === null && <p className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading</p>}
      {jobs && shown.length === 0 && <Empty title={jobs.length ? "Nothing with that status" : "No applications yet"}>{jobs.length ? "Pick another filter." : "After you run the agents on the Tailor page, choose Save to tracker."}</Empty>}

      <ul className="space-y-3">
        {shown.map((j) => {
          const overdue = j.followUpDate && j.followUpDate < today() && ["saved", "applied", "interview"].includes(j.status);
          return (
            <li key={j.id} className="overflow-hidden rounded-lg border border-line bg-surface">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-[180px] flex-1">
                  <div className="font-medium">{j.jobTitle}</div>
                  <div className="text-xs text-muted">{j.company || "No company"} · saved {formatDate(j.createdAt)}{j.atsScore !== null ? ` · ATS ${j.atsScore}%` : ""}</div>
                </div>
                <select aria-label="Status" className={`rounded-md border-0 px-2 py-1.5 text-sm font-medium ${STATUS_CLS[j.status]}`} value={j.status} onChange={(e) => patch(j.id, { status: e.target.value })}>
                  {STATUSES.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
                </select>
                <label className="flex items-center gap-1.5 text-xs text-muted">Follow up
                  <input type="date" className={`${inputCls} w-auto py-1 ${overdue ? "border-missing text-missing" : ""}`} value={j.followUpDate ?? ""} onChange={(e) => patch(j.id, { followUpDate: e.target.value || null })} />
                </label>
                {overdue && <span className="text-xs font-medium text-missing">Overdue</span>}
                {j.jobLink && <a href={j.jobLink} target="_blank" rel="noreferrer" className="text-muted hover:text-ink" aria-label="Open job posting"><ExternalLink size={16} /></a>}
                <button onClick={() => setOpen(open === j.id ? null : j.id)} className="text-muted hover:text-ink" aria-expanded={open === j.id} aria-label="Show saved outputs">{open === j.id ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</button>
              </div>
              {open === j.id && <Outputs job={j} onDelete={() => remove(j.id)} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Outputs({ job, onDelete }: { job: Job; onDelete: () => void }) {
  const s = useStore();
  const tabs = [
    { k: "Resume", text: job.tailoredResume, kind: "resume" as DocKind }, { k: "Cover letter", text: job.coverLetter, kind: "letter" as DocKind },
    { k: "Email", text: job.hrEmail, kind: "email" as DocKind }, { k: "Interview", text: job.interviewSim, kind: "report" as DocKind },
    { k: "Job description", text: job.jdText, kind: "report" as DocKind },
  ].filter((t) => t.text);
  const [tab, setTab] = useState(tabs[0]?.k ?? "");
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const cur = tabs.find((t) => t.k === tab);

  return (
    <div className="border-t border-line">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <div role="tablist" className="flex flex-1 flex-wrap gap-1">
          {tabs.map((t) => <button key={t.k} role="tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)} className={`rounded px-2.5 py-1 text-sm ${tab === t.k ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-ink"}`}>{t.k}</button>)}
        </div>
        {cur && (
          <>
            <Btn onClick={async () => { await copyRich(cur.text!, cur.kind); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check size={14} /> : <Copy size={14} />} Copy</Btn>
            <Btn onClick={() => downloadExport("docx", { title: `${cur.k} ${job.jobTitle}`, text: cur.text!, kind: cur.kind }).catch((e) => s.notify(e.message, "error"))}><FileDown size={14} /> .docx</Btn>
          </>
        )}
        {job.resumeId && <Link href={`/library?open=${job.resumeId}`} className="text-sm text-accent-ink underline">Open in library</Link>}
        {confirm ? <><Btn variant="danger" onClick={onDelete}>Delete for good</Btn><Btn variant="ghost" onClick={() => setConfirm(false)}>Keep it</Btn></> : <Btn variant="ghost" onClick={() => setConfirm(true)}><Trash2 size={14} /> Delete</Btn>}
      </div>
      <div className="max-h-[420px] overflow-y-auto p-5">{cur ? <div className="doc">{cur.text}</div> : <p className="text-sm text-muted">No outputs were saved with this application.</p>}</div>
    </div>
  );
}
