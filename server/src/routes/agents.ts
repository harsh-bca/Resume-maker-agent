import { Router, type Response } from "express";
import { z } from "zod";
import { cfg } from "../config";
import { query } from "../db";
import { LlmError, streamChat } from "../llm";
import { AGENT_MAX_TOKENS, SYSTEM, buildUserPrompt, type AgentKey } from "../prompts";
import { parseAnalysis } from "../ats";

const router = Router();

const Body = z.object({
  jdText: z.string().trim().min(40, "Paste the full job description (at least a few lines).").max(60000),
  jobTitle: z.string().trim().max(200).optional(),
  company: z.string().trim().max(200).optional(),
  resumeText: z.string().max(60000).optional(),
  baseResumeId: z.number().int().positive().optional(),
});

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const send = (res: Response, obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

router.post("/agents/:agent", async (req, res) => {
  const agent = req.params.agent as AgentKey;
  if (!(agent in SYSTEM)) return res.status(404).json({ error: "Unknown agent" });
  const parsed = Body.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid request" });
  const body = parsed.data;

  const [profile] = await query(
    "SELECT full_name, city, phone, email, linkedin, portfolio, master_resume FROM profile WHERE id = 1",
  );

  // Which resume to work from:
  //  - Agent 1 always starts from a saved resume the user picked, otherwise the master resume.
  //  - Agents 2 to 4 prefer the tailored resume sent by the client, then fall back to the same source.
  let resumeText = "";
  let label: "MASTER RESUME" | "TAILORED RESUME" = "MASTER RESUME";
  if (agent !== "analyze" && body.resumeText?.trim()) {
    resumeText = body.resumeText.trim();
    label = "TAILORED RESUME";
  } else if (body.baseResumeId) {
    const [base] = await query("SELECT content FROM resumes WHERE id = $1", [body.baseResumeId]);
    resumeText = base?.content ?? "";
  }
  if (!resumeText) resumeText = profile?.master_resume ?? "";
  if (!resumeText.trim())
    return res.status(400).json({ error: "Add your master resume on the Profile page first." });

  const user = buildUserPrompt({
    jdText: clip(body.jdText, cfg.maxJdChars),
    resumeText: clip(resumeText, cfg.maxResumeChars),
    resumeLabel: label,
    jobTitle: body.jobTitle,
    company: body.company,
    profile: {
      fullName: profile?.full_name ?? "",
      city: profile?.city ?? "",
      phone: profile?.phone ?? "",
      email: profile?.email ?? "",
      linkedin: profile?.linkedin ?? "",
      portfolio: profile?.portfolio ?? "",
    },
    today: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  });

  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  // Cancel the upstream LLM call if the browser goes away or the user re-runs.
  const ac = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) ac.abort();
  });
  const heartbeat = setInterval(() => res.write(": ping\n\n"), 15000);

  let full = "";
  try {
    for await (const chunk of streamChat({ system: SYSTEM[agent], user, maxTokens: AGENT_MAX_TOKENS[agent], signal: ac.signal })) {
      full += chunk;
      send(res, { content: chunk });
    }
    if (!ac.signal.aborted && agent === "analyze" && full) send(res, { meta: parseAnalysis(full) });
  } catch (err) {
    const e = err instanceof LlmError ? err : new LlmError("upstream", err instanceof Error ? err.message : String(err));
    send(res, { error: { kind: e.kind, message: e.message } });
  } finally {
    clearInterval(heartbeat);
    send(res, { done: true });
    res.end();
  }
});

export default router;
