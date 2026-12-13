import { Router } from "express";
import { z } from "zod";
import { cfg } from "../config";
import { toDocx, toPdf } from "../exporter";
import { fetchJobText } from "../jdFetch";

const router = Router();

const ExportBody = z.object({
  title: z.string().trim().max(120).default("document"),
  text: z.string().min(1).max(100000),
  kind: z.enum(["resume", "letter", "email", "report"]).default("report"),
});

router.post("/export/:format", async (req, res) => {
  const format = req.params.format;
  if (format !== "docx" && format !== "pdf") return res.status(404).json({ error: "Unknown format" });
  const p = ExportBody.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Nothing to export." });
  const { title, text, kind } = p.data;
  const filename = (title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "document") + "." + format;
  const buf = format === "docx" ? await toDocx(text, kind) : await toPdf(text, kind);
  res.set({
    "Content-Type": format === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf",
    "Content-Disposition": `attachment; filename="${filename}"`,
  });
  res.send(buf);
});

router.post("/jd/fetch", async (req, res) => {
  const p = z.object({ url: z.string().trim().url() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Enter a valid job link." });
  try {
    res.json({ text: await fetchJobText(p.data.url) });
  } catch (err) {
    res.status(422).json({ error: err instanceof Error ? err.message : "Could not fetch that page." });
  }
});

// Handy when a model ID stops working: lists what your provider currently serves.
router.get("/llm/models", async (_req, res) => {
  if (!cfg.llmApiKey) return res.status(400).json({ error: "LLM_API_KEY is not set." });
  try {
    const r = await fetch(`${cfg.llmBaseUrl}/models`, { headers: { Authorization: `Bearer ${cfg.llmApiKey}` }, signal: AbortSignal.timeout(10000) });
    const data = (await r.json()) as { data?: Array<{ id: string }> };
    res.json({ configured: cfg.llmModels, available: (data.data ?? []).map((m) => m.id).sort() });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Could not list models." });
  }
});

export default router;
