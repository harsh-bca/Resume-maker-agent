import { Router } from "express";
import multer from "multer";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { z } from "zod";
import { camel, query } from "../db";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

const COLS = "full_name, city, phone, email, linkedin, portfolio, master_resume, updated_at";

router.get("/profile", async (_req, res) => {
  const [row] = await query(`SELECT ${COLS} FROM profile WHERE id = 1`);
  res.json(camel(row));
});

const Put = z.object({
  fullName: z.string().max(200),
  city: z.string().max(200),
  phone: z.string().max(100),
  email: z.string().max(200),
  linkedin: z.string().max(300),
  portfolio: z.string().max(300),
  masterResume: z.string().max(100000),
});

router.put("/profile", async (req, res) => {
  const p = Put.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0]?.message ?? "Invalid profile" });
  const d = p.data;
  const [row] = await query(
    `UPDATE profile SET full_name=$1, city=$2, phone=$3, email=$4, linkedin=$5, portfolio=$6, master_resume=$7, updated_at=now()
     WHERE id = 1 RETURNING ${COLS}`,
    [d.fullName, d.city, d.phone, d.email, d.linkedin, d.portfolio, d.masterResume],
  );
  res.json(camel(row));
});

router.post("/profile/upload", upload.single("file"), async (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ error: "Choose a file to upload." });
  const name = f.originalname.toLowerCase();
  let text = "";
  try {
    if (name.endsWith(".pdf")) text = (await extractText(await getDocumentProxy(new Uint8Array(f.buffer)), { mergePages: true })).text;
    else if (name.endsWith(".docx")) text = (await mammoth.extractRawText({ buffer: f.buffer })).value;
    else if (name.endsWith(".txt") || name.endsWith(".md")) text = f.buffer.toString("utf8");
    else return res.status(400).json({ error: "Upload a PDF, DOCX or TXT file." });
  } catch {
    return res.status(400).json({ error: "Could not read that file. Try a different export or paste the text." });
  }
  text = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) return res.status(400).json({ error: "No text found in that file (scanned PDFs are not supported)." });
  res.json({ text });
});

export default router;
