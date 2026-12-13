import { Save, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, uploadResumeFile, type Profile } from "../api";
import { Btn, Field, PageHeader, Spinner, inputCls } from "../components/ui";
import { wordCount } from "../lib/text";
import { useStore } from "../store";

const EMPTY: Profile = { fullName: "", city: "", phone: "", email: "", linkedin: "", portfolio: "", masterResume: "" };

export default function ProfilePage() {
  const { notify } = useStore();
  const [p, setP] = useState<Profile>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { api<Profile>("/profile").then((x) => { setP(x); setLoaded(true); }).catch((e) => notify(e.message, "error")); }, [notify]);
  const set = (k: keyof Profile) => (e: { target: { value: string } }) => setP((x) => ({ ...x, [k]: e.target.value }));

  async function save() {
    setSaving(true);
    try { setP(await api<Profile>("/profile", { method: "PUT", body: p })); notify("Profile saved."); }
    catch (e) { notify(e instanceof Error ? e.message : "Could not save.", "error"); }
    setSaving(false);
  }

  async function upload(f: File) {
    setUploading(true);
    try {
      const text = await uploadResumeFile(f);
      setP((x) => ({ ...x, masterResume: text }));
      notify("Text extracted. Check it, fix any odd line breaks, then save.");
    } catch (e) { notify(e instanceof Error ? e.message : "Upload failed.", "error"); }
    setUploading(false);
  }

  return (
    <div className="mx-auto max-w-3xl p-5 md:p-8">
      <PageHeader title="Your profile">
        <Btn variant="primary" onClick={save} disabled={saving || !loaded}>{saving ? <Spinner /> : <Save size={14} />} Save profile</Btn>
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name"><input className={inputCls} value={p.fullName} onChange={set("fullName")} /></Field>
        <Field label="City"><input className={inputCls} value={p.city} onChange={set("city")} /></Field>
        <Field label="Phone"><input className={inputCls} value={p.phone} onChange={set("phone")} inputMode="tel" /></Field>
        <Field label="Email"><input className={inputCls} value={p.email} onChange={set("email")} inputMode="email" /></Field>
        <Field label="LinkedIn"><input className={inputCls} value={p.linkedin} onChange={set("linkedin")} /></Field>
        <Field label="Portfolio"><input className={inputCls} value={p.portfolio} onChange={set("portfolio")} /></Field>
      </div>
      <div className="mt-6">
        <div className="mb-1 flex items-end justify-between">
          <span className="text-[13px] font-medium">Master resume</span>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted">{wordCount(p.masterResume)} words</span>
            <input ref={file} type="file" accept=".pdf,.docx,.txt,.md" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
            <Btn onClick={() => file.current?.click()} disabled={uploading}>{uploading ? <Spinner /> : <Upload size={14} />} Upload PDF or DOCX</Btn>
          </div>
        </div>
        <textarea aria-label="Master resume" className={`${inputCls} min-h-[420px] resize-y font-serif leading-relaxed`} value={p.masterResume} onChange={set("masterResume")}
          placeholder="Paste your full resume here. Include every job, project and tool, because the agents only use what is written here and never invent anything." />
        <p className="mt-2 text-xs text-muted">This is the source of truth for every tailored version. Keep it complete and accurate. It is stored only in your own database.</p>
      </div>
    </div>
  );
}
