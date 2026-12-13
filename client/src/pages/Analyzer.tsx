import { BookMarked, Brain, Check, Copy, FileDown, FileText, Globe, Mail, MessageSquare, Play, Save, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { api, downloadExport, type AgentKey, type DocKind, type Job, type Resume, type ResumeListItem } from "../api";
import { DocView, KeywordLedger, ScoreRings } from "../components/Analysis";
import { Btn, Field, PageHeader, Spinner, inputCls } from "../components/ui";
import { copyRich } from "../lib/clipboard";
import { stripAtsJson, wordCount } from "../lib/text";
import { useStore } from "../store";

const AGENTS: { key: AgentKey; n: number; title: string; blurb: string; icon: typeof FileText; kind: DocKind }[] = [
  { key: "analyze", n: 1, title: "Resume tailor", blurb: "Reads the job description, audits your resume keyword by keyword, and rewrites it honestly.", icon: FileText, kind: "resume" },
  { key: "cover-letter", n: 2, title: "Cover letter", blurb: "A 300 to 400 word letter built on your strongest matching proof.", icon: Mail, kind: "letter" },
  { key: "email", n: 3, title: "HR email", blurb: "An application email and a follow-up that adds something new.", icon: MessageSquare, kind: "email" },
  { key: "interview", n: 4, title: "Interview practice", blurb: "Ten questions with model answers, a gap drill and rapid-fire prep.", icon: Brain, kind: "report" },
];

export default function Analyzer() {
  const s = useStore();
  const [tab, setTab] = useState<AgentKey>("analyze");
  const [saved, setSaved] = useState<ResumeListItem[]>([]);
  const [fetching, setFetching] = useState(false);
  const [highlight, setHighlight] = useState(true);
  const [copied, setCopied] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveForm, setSaveForm] = useState({ title: "", company: "", tags: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => { api<ResumeListItem[]>("/resumes").then(setSaved).catch(() => {}); }, [s.savedResumeId]);

  const agent = AGENTS.find((a) => a.key === tab)!;
  const st = s.agents[tab];
  const running = st.status === "running";
  const analyzeMeta = s.agents.analyze.meta;
  const display = tab === "analyze" ? stripAtsJson(st.text) : st.text;
  // For Agent 1 the useful artifact is the resume itself; for the others it is the whole output.
  const exportText = tab === "analyze" ? (analyzeMeta?.resume ?? display) : display;
  const exportTitle = `${tab === "analyze" ? "Resume" : agent.title} ${s.jobTitle || analyzeMeta?.jobTitle || ""} ${s.company || analyzeMeta?.company || ""}`.trim();
  const anyOutput = Object.values(s.agents).some((a) => a.text);

  async function fetchJd() {
    setFetching(true);
    try {
      const { text } = await api<{ text: string }>("/jd/fetch", { body: { url: s.jobLink } });
      s.setJdText(text);
      s.notify("Job description filled in. Check it before you run an agent.");
    } catch (e) { s.notify(e instanceof Error ? e.message : "Could not fetch that page.", "error"); }
    setFetching(false);
  }

  async function doCopy(text: string, kind: DocKind) {
    await copyRich(text, kind);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function doExport(format: "docx" | "pdf") {
    try { await downloadExport(format, { title: exportTitle || "ApplyAI", text: exportText, kind: agent.kind }); }
    catch (e) { s.notify(e instanceof Error ? e.message : "Export failed.", "error"); }
  }

  function openSave() {
    setSaveForm({ title: s.jobTitle || analyzeMeta?.jobTitle || "", company: s.company || analyzeMeta?.company || "", tags: "" });
    setSaveOpen(true);
  }

  async function saveResume() {
    const content = analyzeMeta?.resume ?? stripAtsJson(s.agents.analyze.text);
    setSaving(true);
    try {
      const r = await api<Resume>("/resumes", {
        body: {
          jobTitle: saveForm.title, company: saveForm.company || undefined, content,
          report: stripAtsJson(s.agents.analyze.text), keywords: analyzeMeta?.keywords, jdText: s.jdText,
          atsBefore: analyzeMeta?.scores?.before ?? null, atsAfter: analyzeMeta?.scores?.after ?? null,
          matchScore: analyzeMeta?.matchScore ?? analyzeMeta?.scores?.after ?? null,
          tags: saveForm.tags.split(",").map((t) => t.trim()).filter(Boolean),
        },
      });
      s.setSavedResumeId(r.id);
      setSaveOpen(false);
      s.notify(`Saved to your library as ${r.jobTitle}, version ${r.version}.`);
    } catch (e) { s.notify(e instanceof Error ? e.message : "Could not save.", "error"); }
    setSaving(false);
  }

  async function saveApplication() {
    const m = analyzeMeta;
    try {
      await api<Job>("/jobs", {
        body: {
          jobTitle: s.jobTitle || m?.jobTitle || "Untitled role", company: s.company || m?.company || undefined, jobLink: s.jobLink || undefined, jdText: s.jdText,
          tailoredResume: m?.resume ?? (s.agents.analyze.text ? stripAtsJson(s.agents.analyze.text) : undefined),
          coverLetter: s.agents["cover-letter"].text || undefined, hrEmail: s.agents.email.text || undefined, interviewSim: s.agents.interview.text || undefined,
          atsScore: m?.scores?.after ?? null, matchScore: m?.matchScore ?? m?.scores?.after ?? null, resumeId: s.savedResumeId,
        },
      });
      s.notify("Saved to your tracker.");
    } catch (e) { s.notify(e instanceof Error ? e.message : "Could not save.", "error"); }
  }

  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      <section className="w-full shrink-0 space-y-4 border-b border-line bg-surface p-5 lg:w-[350px] lg:border-b-0 lg:border-r">
        <PageHeader title="Tailor for a job" />
        <Field label="Job title"><input className={inputCls} value={s.jobTitle} onChange={(e) => s.setJobTitle(e.target.value)} placeholder="Data Analyst" /></Field>
        <Field label="Company"><input className={inputCls} value={s.company} onChange={(e) => s.setCompany(e.target.value)} placeholder="Optional" /></Field>
        <Field label="Job link">
          <div className="flex gap-2">
            <input className={inputCls} value={s.jobLink} onChange={(e) => s.setJobLink(e.target.value)} placeholder="https://" inputMode="url" />
            <Btn onClick={fetchJd} disabled={!s.jobLink.startsWith("http") || fetching} title="Fill the description from this link">{fetching ? <Spinner /> : <Globe size={15} />} Fetch</Btn>
          </div>
        </Field>
        <Field label="Job description" hint={`${wordCount(s.jdText)} words. Long descriptions are trimmed to fit the free model limits.`}>
          <textarea className={`${inputCls} min-h-[210px] resize-y leading-relaxed`} value={s.jdText} onChange={(e) => s.setJdText(e.target.value)} placeholder="Paste the full job description" />
        </Field>
        <Field label="Start from" hint="Reuse a resume you tailored before as the base for this job.">
          <select className={inputCls} value={s.baseResumeId ?? ""} onChange={(e) => s.setBaseResumeId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Master resume (from Profile)</option>
            {saved.map((r) => <option key={r.id} value={r.id}>{r.jobTitle}{r.company ? `, ${r.company}` : ""} (v{r.version})</option>)}
          </select>
        </Field>
        <div className="flex flex-wrap gap-2 pt-1">
          <Btn variant="primary" onClick={() => { setTab("analyze"); s.runAgent("analyze"); }} disabled={s.agents.analyze.status === "running"}>
            {s.agents.analyze.status === "running" ? <Spinner /> : <Play size={14} />} Tailor my resume
          </Btn>
          {anyOutput && <Btn onClick={saveApplication}><Save size={14} /> Save to tracker</Btn>}
          {anyOutput && <Btn variant="ghost" onClick={s.resetAll}>Clear results</Btn>}
        </div>
      </section>

      <section className="min-w-0 flex-1 p-4 md:p-6">
        <div role="tablist" className="mb-4 flex flex-wrap gap-1 border-b border-line">
          {AGENTS.map((a) => {
            const x = s.agents[a.key];
            return (
              <button key={a.key} role="tab" aria-selected={tab === a.key} onClick={() => setTab(a.key)}
                className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium ${tab === a.key ? "border-accent text-accent-ink" : "border-transparent text-muted hover:text-ink"}`}>
                <a.icon size={15} /> {a.title}
                {x.status === "running" && <Spinner />}
                {x.status === "done" && <Check size={14} className="text-accent" aria-label="Done" />}
                {x.status === "error" && <span className="size-2 rounded-full bg-missing" aria-label="Error" />}
              </button>
            );
          })}
        </div>

        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="max-w-xl text-sm text-muted">{agent.blurb}</p>
            <div className="flex flex-wrap items-center gap-2">
              {running
                ? <Btn onClick={() => s.stopAgent(tab)}><Square size={13} /> Stop</Btn>
                : <Btn variant={st.status === "done" ? "secondary" : "primary"} onClick={() => s.runAgent(tab)}><Play size={13} /> {st.status === "done" ? "Run again" : "Run"}</Btn>}
              {display && !running && (
                <>
                  <Btn onClick={() => doCopy(exportText, agent.kind)}>{copied ? <Check size={14} /> : <Copy size={14} />} {tab === "analyze" ? "Copy resume" : "Copy"}</Btn>
                  <Btn onClick={() => doExport("docx")}><FileDown size={14} /> .docx</Btn>
                  <Btn onClick={() => doExport("pdf")}><FileDown size={14} /> .pdf</Btn>
                </>
              )}
            </div>
          </div>

          {tab === "analyze" && analyzeMeta && <><ScoreRings meta={analyzeMeta} /><KeywordLedger keywords={analyzeMeta.keywords} /></>}

          {tab === "analyze" && st.status === "done" && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-accent-soft/50 px-4 py-2.5 text-sm">
              {s.savedResumeId ? (
                <span className="flex items-center gap-2 text-accent-ink"><Check size={15} /> Saved to your library. <Link href={`/library?open=${s.savedResumeId}`} className="font-medium underline">Open it</Link></span>
              ) : saveOpen ? (
                <div className="flex w-full flex-wrap items-end gap-2">
                  <label className="min-w-[160px] flex-1 text-xs text-muted">Job title<input className={`${inputCls} mt-0.5`} value={saveForm.title} onChange={(e) => setSaveForm({ ...saveForm, title: e.target.value })} /></label>
                  <label className="min-w-[140px] flex-1 text-xs text-muted">Company<input className={`${inputCls} mt-0.5`} value={saveForm.company} onChange={(e) => setSaveForm({ ...saveForm, company: e.target.value })} /></label>
                  <label className="min-w-[140px] flex-1 text-xs text-muted">Tags (comma separated)<input className={`${inputCls} mt-0.5`} value={saveForm.tags} onChange={(e) => setSaveForm({ ...saveForm, tags: e.target.value })} placeholder="power bi, sql" /></label>
                  <Btn variant="primary" onClick={saveResume} disabled={!saveForm.title.trim() || saving}>{saving ? <Spinner /> : <BookMarked size={14} />} Save resume</Btn>
                  <Btn variant="ghost" onClick={() => setSaveOpen(false)}>Cancel</Btn>
                </div>
              ) : (
                <>
                  <span>{analyzeMeta?.resume ? "Keep this resume so you can reuse it for similar roles." : "The resume section could not be isolated, so the whole output will be saved."}</span>
                  <Btn variant="primary" onClick={openSave}><BookMarked size={14} /> Save to resume library</Btn>
                </>
              )}
            </div>
          )}

          <div className="min-h-[320px] p-5">
            {st.status === "error" && <p className="mb-3 rounded-md bg-missing-soft px-3 py-2 text-sm text-missing" role="alert">{st.error}</p>}
            {!display && st.status !== "error" && (
              <p className="py-16 text-center text-sm text-muted">{running ? "Starting up. The first words can take a few seconds." : "Paste a job description on the left, then run this agent."}</p>
            )}
            {display && (
              <>
                {tab === "analyze" && analyzeMeta?.keywords.length ? (
                  <label className="mb-3 flex items-center gap-2 text-xs text-muted">
                    <input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} /> Highlight keywords that appear in the text
                  </label>
                ) : null}
                <DocView text={display} keywords={analyzeMeta?.keywords} highlight={tab === "analyze" && highlight} streaming={running} />
                <p className="mt-4 text-xs text-muted">{wordCount(display)} words</p>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
