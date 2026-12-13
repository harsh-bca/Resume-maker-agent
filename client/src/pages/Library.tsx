import { ArrowLeft, Check, Copy, FileDown, Plus, Replace, Save, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { api, downloadExport, type Resume, type ResumeListItem } from "../api";
import { DocView, KeywordLedger } from "../components/Analysis";
import { Btn, Empty, Field, PageHeader, Spinner, inputCls } from "../components/ui";
import { copyRich } from "../lib/clipboard";
import { formatDate, wordCount } from "../lib/text";
import { useStore } from "../store";

interface Draft { jobTitle: string; company: string; tags: string; notes: string; content: string }
const BLANK: Draft = { jobTitle: "", company: "", tags: "", notes: "", content: "" };

export default function Library() {
  const s = useStore();
  const [, nav] = useLocation();
  const params = new URLSearchParams(useSearch());
  const openParam = params.get("open");
  const [items, setItems] = useState<ResumeListItem[] | null>(null);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<number | "new" | null>(openParam ? Number(openParam) : null);

  const load = useCallback(async (query = "") => {
    try { setItems(await api<ResumeListItem[]>(`/resumes${query ? `?q=${encodeURIComponent(query)}` : ""}`)); }
    catch (e) { s.notify(e instanceof Error ? e.message : "Could not load the library.", "error"); setItems([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { const t = setTimeout(() => load(q), 200); return () => clearTimeout(t); }, [q, load]);
  useEffect(() => { if (openParam) setSelected(Number(openParam)); }, [openParam]);

  // Group by job title (case-insensitive), newest group first.
  const groups = useMemo(() => {
    const map = new Map<string, { title: string; rows: ResumeListItem[] }>();
    for (const r of items ?? []) {
      const key = r.jobTitle.toLowerCase();
      if (!map.has(key)) map.set(key, { title: r.jobTitle, rows: [] });
      map.get(key)!.rows.push(r);
    }
    return [...map.values()];
  }, [items]);

  const closeDetail = () => { setSelected(null); if (openParam) nav("/library"); };

  return (
    <div className="flex min-h-full">
      <section className={`${selected !== null ? "hidden lg:block" : ""} w-full shrink-0 p-5 md:p-8 lg:w-[420px] lg:border-r lg:border-line`}>
        <PageHeader title="Resume library">
          <Btn variant="primary" onClick={() => setSelected("new")}><Plus size={14} /> Add resume</Btn>
        </PageHeader>
        <p className="-mt-2 mb-4 text-sm text-muted">Every tailored resume you save, grouped by job title, ready to reuse.</p>
        <div className="relative mb-5">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className={`${inputCls} pl-9`} placeholder="Search title, company, tag or text" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search resumes" />
        </div>

        {items === null && <p className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading</p>}
        {items?.length === 0 && (
          q ? <Empty title="No matches">Try a different word, or clear the search.</Empty>
            : <Empty title="No saved resumes yet">Tailor a resume for a job, then choose <b>Save to resume library</b>. You can also add an existing resume yourself.</Empty>
        )}
        <div className="space-y-5">
          {groups.map((g) => (
            <div key={g.title.toLowerCase()}>
              <h2 className="mb-1.5 flex items-baseline justify-between font-display text-base font-semibold">{g.title}<span className="text-xs font-normal text-muted">{g.rows.length} saved</span></h2>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {g.rows.map((r) => (
                  <li key={r.id}>
                    <button onClick={() => setSelected(r.id)} className={`w-full px-3.5 py-3 text-left hover:bg-accent-soft/40 ${selected === r.id ? "bg-accent-soft/60" : ""}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{r.company || "No company"} <span className="font-normal text-muted">v{r.version}</span></span>
                        {r.atsAfter !== null && <span className="rounded bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-accent-ink" title="ATS score after tailoring">{r.atsAfter}%</span>}
                      </div>
                      <div className="mt-0.5 text-xs text-muted">{formatDate(r.updatedAt)}{r.tags.length ? ` · ${r.tags.join(", ")}` : ""}</div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className={`${selected === null ? "hidden lg:block" : ""} min-w-0 flex-1 p-5 md:p-8`}>
        {selected === null
          ? <div className="grid h-full min-h-[240px] place-items-center text-sm text-muted">Select a resume to view, edit or reuse it.</div>
          : <Detail key={selected} id={selected} onClose={closeDetail} onChanged={(newId) => { load(q); if (newId) setSelected(newId); }} />}
      </section>
    </div>
  );
}

function Detail({ id, onClose, onChanged }: { id: number | "new"; onClose: () => void; onChanged: (newId?: number) => void }) {
  const s = useStore();
  const [, nav] = useLocation();
  const [resume, setResume] = useState<Resume | null>(null);
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [mode, setMode] = useState<"preview" | "edit">(id === "new" ? "edit" : "preview");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (id === "new") return;
    api<Resume>(`/resumes/${id}`).then((r) => {
      setResume(r);
      setDraft({ jobTitle: r.jobTitle, company: r.company ?? "", tags: r.tags.join(", "), notes: r.notes ?? "", content: r.content });
    }).catch((e) => { s.notify(e.message, "error"); onClose(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const tags = draft.tags.split(",").map((t) => t.trim()).filter(Boolean);
  const dirty = id === "new" || (resume !== null && (draft.jobTitle !== resume.jobTitle || draft.company !== (resume.company ?? "") || draft.notes !== (resume.notes ?? "") || draft.content !== resume.content || tags.join(",") !== resume.tags.join(",")));

  async function save() {
    setBusy(true);
    try {
      if (id === "new") {
        const r = await api<Resume>("/resumes", { body: { jobTitle: draft.jobTitle, company: draft.company || undefined, content: draft.content, tags, notes: draft.notes || undefined } });
        s.notify("Added to your library.");
        onChanged(r.id);
      } else {
        const r = await api<Resume>(`/resumes/${id}`, { method: "PATCH", body: { jobTitle: draft.jobTitle, company: draft.company || null, content: draft.content, tags, notes: draft.notes || null } });
        setResume(r);
        s.notify("Changes saved.");
        onChanged();
      }
    } catch (e) { s.notify(e instanceof Error ? e.message : "Could not save.", "error"); }
    setBusy(false);
  }

  async function remove() {
    if (id === "new") return;
    try { await api(`/resumes/${id}`, { method: "DELETE" }); s.notify("Deleted."); onChanged(); onClose(); }
    catch (e) { s.notify(e instanceof Error ? e.message : "Could not delete.", "error"); }
  }

  const fileTitle = `Resume ${draft.jobTitle} ${draft.company}`.trim();
  async function doExport(f: "docx" | "pdf") {
    try { await downloadExport(f, { title: fileTitle, text: draft.content, kind: "resume" }); }
    catch (e) { s.notify(e instanceof Error ? e.message : "Export failed.", "error"); }
  }

  if (id !== "new" && !resume) return <p className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading</p>;
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  return (
    <div className="mx-auto max-w-3xl">
      <button onClick={onClose} className="mb-3 flex items-center gap-1 text-sm text-muted hover:text-ink lg:hidden"><ArrowLeft size={15} /> Back to library</button>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Job title"><input className={inputCls} value={draft.jobTitle} onChange={set("jobTitle")} placeholder="Data Analyst" /></Field>
        <Field label="Company"><input className={inputCls} value={draft.company} onChange={set("company")} placeholder="Optional" /></Field>
        <Field label="Tags" hint="Separate with commas"><input className={inputCls} value={draft.tags} onChange={set("tags")} placeholder="power bi, sql, remote" /></Field>
        <Field label="Notes"><input className={inputCls} value={draft.notes} onChange={set("notes")} placeholder="Where you used it, who you sent it to" /></Field>
      </div>

      {resume && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
          <span>Version {resume.version}</span>
          <span>Saved {formatDate(resume.createdAt)}</span>
          {resume.atsBefore !== null && resume.atsAfter !== null && <span>ATS score {resume.atsBefore}% to {resume.atsAfter}%</span>}
          {resume.matchScore !== null && <span>Match {resume.matchScore}%</span>}
          <span>{wordCount(draft.content)} words</span>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Btn variant="primary" onClick={save} disabled={busy || !dirty || !draft.jobTitle.trim() || draft.content.trim().length < 40}>{busy ? <Spinner /> : <Save size={14} />} {id === "new" ? "Add to library" : "Save changes"}</Btn>
        {id !== "new" && (
          <Btn onClick={() => { s.setBaseResumeId(id); s.notify("The next tailoring will start from this resume."); nav("/"); }}><Replace size={14} /> Use as base for a new job</Btn>
        )}
        <Btn onClick={async () => { await copyRich(draft.content, "resume"); setCopied(true); setTimeout(() => setCopied(false), 1500); }} disabled={!draft.content}>{copied ? <Check size={14} /> : <Copy size={14} />} Copy</Btn>
        <Btn onClick={() => doExport("docx")} disabled={!draft.content}><FileDown size={14} /> .docx</Btn>
        <Btn onClick={() => doExport("pdf")} disabled={!draft.content}><FileDown size={14} /> .pdf</Btn>
        {id !== "new" && (confirmDelete
          ? <><Btn variant="danger" onClick={remove}>Delete for good</Btn><Btn variant="ghost" onClick={() => setConfirmDelete(false)}>Keep it</Btn></>
          : <Btn variant="ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={14} /> Delete</Btn>)}
      </div>

      {resume?.keywords && resume.keywords.length > 0 && <div className="mt-5 overflow-hidden rounded-lg border border-line"><KeywordLedger keywords={resume.keywords} /></div>}

      <div className="mt-5 overflow-hidden rounded-lg border border-line bg-surface">
        <div role="tablist" className="flex border-b border-line">
          {(["preview", "edit"] as const).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`px-4 py-2 text-sm font-medium ${mode === m ? "border-b-2 border-accent text-accent-ink" : "text-muted hover:text-ink"}`}>{m === "preview" ? "Preview" : "Edit text"}</button>
          ))}
        </div>
        <div className="p-5">
          {mode === "preview"
            ? <DocView text={draft.content || "Nothing here yet. Switch to Edit text and paste the resume."} keywords={resume?.keywords ?? undefined} highlight />
            : <textarea aria-label="Resume text" className={`${inputCls} min-h-[460px] resize-y font-serif leading-relaxed`} value={draft.content} onChange={set("content")} placeholder="Paste the resume text" />}
        </div>
      </div>
    </div>
  );
}
