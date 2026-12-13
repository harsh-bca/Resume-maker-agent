import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { authRequired, clearCookie, isAuthed, issueCookie, passwordMatches, requireAuth } from "./auth";
import agents from "./routes/agents";
import jobs from "./routes/jobs";
import misc from "./routes/misc";
import profile from "./routes/profile";
import resumes from "./routes/resumes";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "10mb" })); // agent outputs are large

  const api = express.Router();
  api.get("/healthz", (_req, res) => res.json({ status: "ok" }));

  api.post("/auth/login", rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }), (req, res) => {
    const p = z.object({ password: z.string().max(500) }).safeParse(req.body);
    if (!authRequired()) return res.json({ ok: true });
    if (!p.success || !passwordMatches(p.data.password)) return res.status(401).json({ error: "Wrong password." });
    issueCookie(res);
    res.json({ ok: true });
  });
  api.post("/auth/logout", (_req, res) => {
    clearCookie(res);
    res.json({ ok: true });
  });
  api.get("/auth/me", (req, res) => res.json({ authRequired: authRequired(), ok: isAuthed(req) }));

  api.use(requireAuth);
  api.use("/agents", rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Wait a minute." } }));
  api.use(agents);
  api.use(profile);
  api.use(resumes);
  api.use(jobs);
  api.use(misc);
  api.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use("/api", api);

  // Serve the built frontend (single deployable service).
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === "GET" ? res.sendFile(path.join(dist, "index.html"), (err) => err && next()) : next()));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    if (res.headersSent) return res.end();
    const msg = err instanceof Error ? err.message : "Server error";
    res.status(/too large|limit/i.test(msg) ? 413 : 500).json({ error: msg });
  });
  return app;
}
