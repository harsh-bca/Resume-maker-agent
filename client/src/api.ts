export type AgentKey = "analyze" | "cover-letter" | "email" | "interview";
export type Status = "saved" | "applied" | "interview" | "offer" | "rejected";
export type KeywordStatus = "EXACT" | "ADDABLE" | "PARTIAL" | "MISSING";
export type DocKind = "resume" | "letter" | "email" | "report";

export interface Keyword { term: string; bucket: string; status: KeywordStatus }
export interface Scores { total: number; exact: number; addable: number; partial: number; missing: number; before: number; after: number }
export interface Analysis { keywords: Keyword[]; scores: Scores | null; matchScore: number | null; jobTitle: string | null; company: string | null; resume: string | null }

export interface Profile { fullName: string; city: string; phone: string; email: string; linkedin: string; portfolio: string; masterResume: string }
export interface ResumeListItem { id: number; jobTitle: string; company: string | null; version: number; atsBefore: number | null; atsAfter: number | null; matchScore: number | null; tags: string[]; notes: string | null; createdAt: string; updatedAt: string; preview: string }
export interface Resume extends Omit<ResumeListItem, "preview"> { content: string; report: string | null; keywords: Keyword[] | null; jdText: string | null }
export interface Job {
  id: number; jobTitle: string; company: string | null; jobLink: string | null; jdText: string;
  tailoredResume: string | null; coverLetter: string | null; hrEmail: string | null; interviewSim: string | null;
  atsScore: number | null; matchScore: number | null; status: Status; followUpDate: string | null; notes: string | null; resumeId: number | null; createdAt: string;
}
export interface Stats { total: number; avgAtsScore: number | null; avgMatchScore: number | null; overdueFollowUps: number; byStatus: Record<string, number> }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function parseError(res: Response): Promise<ApiError> {
  let msg = `Request failed (${res.status})`;
  try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* not JSON */ }
  if (res.status === 401) window.dispatchEvent(new Event("auth-required"));
  return new ApiError(res.status, msg);
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers: init.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) throw await parseError(res);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export async function uploadResumeFile(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/profile/upload", { method: "POST", body: fd });
  if (!res.ok) throw await parseError(res);
  return ((await res.json()) as { text: string }).text;
}

export async function downloadExport(format: "docx" | "pdf", doc: { title: string; text: string; kind: DocKind }) {
  const res = await fetch(`/api/export/${format}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(doc) });
  if (!res.ok) throw await parseError(res);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `${doc.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "document"}.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
