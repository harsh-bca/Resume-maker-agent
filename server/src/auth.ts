import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { cfg } from "./config";

const COOKIE = "applyai_session";
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

const secret = () => cfg.sessionSecret || crypto.createHash("sha256").update("applyai:" + cfg.appPassword).digest("hex");
const sign = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("base64url");

export const authRequired = () => cfg.appPassword.length > 0;

export function passwordMatches(input: string): boolean {
  const a = crypto.createHash("sha256").update(input).digest();
  const b = crypto.createHash("sha256").update(cfg.appPassword).digest();
  return crypto.timingSafeEqual(a, b);
}

export function issueCookie(res: Response) {
  const exp = String(Date.now() + MAX_AGE_MS);
  const token = `${exp}.${sign(exp)}`;
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: MAX_AGE_MS, path: "/" });
}

export function clearCookie(res: Response) {
  res.clearCookie(COOKIE, { path: "/" });
}

function readCookie(req: Request): string | undefined {
  const header = req.headers.cookie ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === COOKIE) return rest.join("=");
  }
  return undefined;
}

export function isAuthed(req: Request): boolean {
  if (!authRequired()) return true;
  const token = readCookie(req);
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = sign(exp);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (isAuthed(req)) return next();
  res.status(401).json({ error: "Login required" });
}
