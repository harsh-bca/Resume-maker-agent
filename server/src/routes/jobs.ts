import { Router } from "express";
import { z } from "zod";
import { camel, query } from "../db";

const router = Router();

const COLS = `id, job_title, company, job_link, jd_text, tailored_resume, cover_letter, hr_email, interview_sim,
  ats_score, match_score, status, to_char(follow_up_date, 'YYYY-MM-DD') AS follow_up_date, notes, resume_id, created_at`;
const STATUSES = ["saved", "applied", "interview", "offer", "rejected"] as const;

// Registered BEFORE /jobs/:id so "stats" is not parsed as an id.
router.get("/jobs/stats", async (_req, res) => {
  const [t] = await query(
    `SELECT COUNT(*)::int AS total, AVG(ats_score)::float AS avg_ats, AVG(match_score)::float AS avg_match,
            COUNT(*) FILTER (WHERE follow_up_date < CURRENT_DATE AND status IN ('saved','applied','interview'))::int AS overdue
     FROM jobs`,
  );
  const byStatus = await query(`SELECT status, COUNT(*)::int AS n FROM jobs GROUP BY status`);
  res.json({
    total: t.total,
    avgAtsScore: t.avg_ats,
    avgMatchScore: t.avg_match,
    overdueFollowUps: t.overdue,
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])),
  });
});

router.get("/jobs", async (_req, res) => {
  const rows = await query(`SELECT ${COLS} FROM jobs ORDER BY created_at DESC`);
  res.json(rows.map(camel));
});

router.get("/jobs/:id", async (req, res) => {
  const [row] = await query(`SELECT ${COLS} FROM jobs WHERE id = $1`, [Number(req.params.id)]);
  if (!row) return res.status(404).json({ error: "Application not found" });
  res.json(camel(row));
});

const text = (n: number) => z.string().max(n).optional();
const Create = z.object({
  jobTitle: z.string().trim().min(1).max(200),
  company: text(200),
  jobLink: text(2000),
  jdText: z.string().min(1).max(100000),
  tailoredResume: text(100000),
  coverLetter: text(100000),
  hrEmail: text(100000),
  interviewSim: text(100000),
  atsScore: z.number().int().min(0).max(100).nullable().optional(),
  matchScore: z.number().int().min(0).max(100).nullable().optional(),
  status: z.enum(STATUSES).optional(),
  resumeId: z.number().int().positive().nullable().optional(),
});

router.post("/jobs", async (req, res) => {
  const p = Create.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0]?.message ?? "Invalid application" });
  const d = p.data;
  const [row] = await query(
    `INSERT INTO jobs (job_title, company, job_link, jd_text, tailored_resume, cover_letter, hr_email, interview_sim, ats_score, match_score, status, resume_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING ${COLS}`,
    [d.jobTitle, d.company || null, d.jobLink || null, d.jdText, d.tailoredResume || null, d.coverLetter || null, d.hrEmail || null,
     d.interviewSim || null, d.atsScore ?? null, d.matchScore ?? null, d.status ?? "saved", d.resumeId ?? null],
  );
  res.status(201).json(camel(row));
});

const Patch = z.object({
  status: z.enum(STATUSES).optional(),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  jobTitle: z.string().trim().min(1).max(200).optional(),
  company: z.string().max(200).nullable().optional(),
  jobLink: z.string().max(2000).nullable().optional(),
});
const PATCH_COLUMNS: Record<string, string> = {
  status: "status", followUpDate: "follow_up_date", notes: "notes", jobTitle: "job_title", company: "company", jobLink: "job_link",
};

router.patch("/jobs/:id", async (req, res) => {
  const p = Patch.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0]?.message ?? "Invalid update" });
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [key, value] of Object.entries(p.data)) {
    if (value === undefined) continue;
    params.push(value === "" ? null : value);
    sets.push(`${PATCH_COLUMNS[key]} = $${params.length}`);
  }
  if (!sets.length) return res.status(400).json({ error: "Nothing to update" });
  params.push(Number(req.params.id));
  const [row] = await query(`UPDATE jobs SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING ${COLS}`, params);
  if (!row) return res.status(404).json({ error: "Application not found" });
  res.json(camel(row));
});

router.delete("/jobs/:id", async (req, res) => {
  await query("DELETE FROM jobs WHERE id = $1", [Number(req.params.id)]);
  res.status(204).end();
});

export default router;
