import { Router } from "express";
import { z } from "zod";
import { camel, query } from "../db";

const router = Router();

const LIST_COLS = `id, job_title, company, version, ats_before, ats_after, match_score, tags, notes, created_at, updated_at, left(content, 220) AS preview`;
const FULL_COLS = `id, job_title, company, version, content, report, keywords, jd_text, ats_before, ats_after, match_score, tags, notes, created_at, updated_at`;

const tagsSchema = z.array(z.string().trim().min(1).max(40)).max(20);

router.get("/resumes", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const rows = q
    ? await query(
        `SELECT ${LIST_COLS} FROM resumes
         WHERE job_title ILIKE $1 OR company ILIKE $1 OR content ILIKE $1 OR array_to_string(tags, ' ') ILIKE $1
         ORDER BY updated_at DESC`,
        [`%${q.replace(/[%_]/g, "\\$&")}%`],
      )
    : await query(`SELECT ${LIST_COLS} FROM resumes ORDER BY updated_at DESC`);
  res.json(rows.map(camel));
});

router.get("/resumes/:id", async (req, res) => {
  const [row] = await query(`SELECT ${FULL_COLS} FROM resumes WHERE id = $1`, [Number(req.params.id)]);
  if (!row) return res.status(404).json({ error: "Resume not found" });
  res.json(camel(row));
});

const Create = z.object({
  jobTitle: z.string().trim().min(1, "Enter the job title this resume is for.").max(200),
  company: z.string().trim().max(200).optional(),
  content: z.string().trim().min(40, "The resume text is too short.").max(100000),
  report: z.string().max(100000).optional(),
  keywords: z.array(z.unknown()).max(200).optional(),
  jdText: z.string().max(100000).optional(),
  atsBefore: z.number().int().min(0).max(100).nullable().optional(),
  atsAfter: z.number().int().min(0).max(100).nullable().optional(),
  matchScore: z.number().int().min(0).max(100).nullable().optional(),
  tags: tagsSchema.optional(),
  notes: z.string().max(5000).optional(),
});

router.post("/resumes", async (req, res) => {
  const p = Create.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0]?.message ?? "Invalid resume" });
  const d = p.data;
  // Version = how many resumes already exist for the same title and company, plus one.
  const [{ n }] = await query(
    `SELECT COUNT(*)::int AS n FROM resumes WHERE lower(job_title) = lower($1) AND lower(coalesce(company,'')) = lower($2)`,
    [d.jobTitle, d.company ?? ""],
  );
  const [row] = await query(
    `INSERT INTO resumes (job_title, company, version, content, report, keywords, jd_text, ats_before, ats_after, match_score, tags, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING ${FULL_COLS}`,
    [d.jobTitle, d.company || null, n + 1, d.content, d.report ?? null, d.keywords ? JSON.stringify(d.keywords) : null, d.jdText ?? null,
     d.atsBefore ?? null, d.atsAfter ?? null, d.matchScore ?? null, d.tags ?? [], d.notes ?? null],
  );
  res.status(201).json(camel(row));
});

const Patch = z.object({
  jobTitle: z.string().trim().min(1).max(200).optional(),
  company: z.string().trim().max(200).nullable().optional(),
  content: z.string().trim().min(40).max(100000).optional(),
  tags: tagsSchema.optional(),
  notes: z.string().max(5000).nullable().optional(),
});
const PATCH_COLUMNS: Record<string, string> = { jobTitle: "job_title", company: "company", content: "content", tags: "tags", notes: "notes" };

router.patch("/resumes/:id", async (req, res) => {
  const p = Patch.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0]?.message ?? "Invalid update" });
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [key, value] of Object.entries(p.data)) {
    if (value === undefined) continue;
    params.push(key === "company" ? value || null : value);
    sets.push(`${PATCH_COLUMNS[key]} = $${params.length}`);
  }
  if (!sets.length) return res.status(400).json({ error: "Nothing to update" });
  params.push(Number(req.params.id));
  const [row] = await query(`UPDATE resumes SET ${sets.join(", ")}, updated_at = now() WHERE id = $${params.length} RETURNING ${FULL_COLS}`, params);
  if (!row) return res.status(404).json({ error: "Resume not found" });
  res.json(camel(row));
});

router.delete("/resumes/:id", async (req, res) => {
  await query("DELETE FROM resumes WHERE id = $1", [Number(req.params.id)]);
  res.status(204).end();
});

export default router;
