import { AlignmentType, BorderStyle, Document, Packer, Paragraph, TextRun } from "docx";
import PDFDocument from "pdfkit";

export type DocKind = "resume" | "letter" | "email" | "report";

const FONT: Record<DocKind, { docx: string; pdf: "Times" | "Helvetica"; size: number }> = {
  resume: { docx: "Times New Roman", pdf: "Times", size: 11 },
  letter: { docx: "Calibri", pdf: "Helvetica", size: 11 },
  email: { docx: "Arial", pdf: "Helvetica", size: 11 },
  report: { docx: "Calibri", pdf: "Helvetica", size: 10.5 },
};

export type LineType = "name" | "heading" | "bullet" | "blank" | "text";
export interface Line {
  type: LineType;
  text: string;
}

const BULLET = /^\s*(?:•|-|\*|–)\s+/;

/** Classify plain-text lines (UPPERCASE headings, • bullets) so exports look like a real document. */
export function parseLines(text: string, kind: DocKind): Line[] {
  const raw = text.replace(/\r/g, "").split("\n");
  const out: Line[] = [];
  let nameDone = kind !== "resume";
  for (const l of raw) {
    const t = l.trim();
    if (!t) {
      if (out.length && out[out.length - 1].type !== "blank") out.push({ type: "blank", text: "" });
      continue;
    }
    if (!nameDone) {
      out.push({ type: "name", text: t });
      nameDone = true;
    } else if (BULLET.test(l)) {
      out.push({ type: "bullet", text: t.replace(BULLET, "") });
    } else if (/^[A-Z][A-Z &/,'()+-]{2,48}$/.test(t) && /[A-Z]{3}/.test(t)) {
      out.push({ type: "heading", text: t });
    } else {
      out.push({ type: "text", text: t });
    }
  }
  while (out.length && out[out.length - 1].type === "blank") out.pop();
  return out;
}

export async function toDocx(text: string, kind: DocKind): Promise<Buffer> {
  const f = FONT[kind];
  const size = f.size * 2;
  const run = (t: string, extra: { bold?: boolean; size?: number } = {}) =>
    new TextRun({ text: t, font: f.docx, size: extra.size ?? size, bold: extra.bold });
  const paragraphs = parseLines(text, kind).map((ln) => {
    switch (ln.type) {
      case "name":
        return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [run(ln.text, { bold: true, size: 32 })] });
      case "heading":
        return new Paragraph({
          spacing: { before: 200, after: 80 },
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "808080", space: 1 } },
          children: [run(ln.text, { bold: true })],
        });
      case "bullet":
        return new Paragraph({ bullet: { level: 0 }, spacing: { after: 40 }, children: [run(ln.text)] });
      case "blank":
        return new Paragraph({ children: [] });
      default:
        return new Paragraph({ spacing: { after: 40 }, alignment: kind === "resume" && out0(ln.text) ? AlignmentType.CENTER : AlignmentType.LEFT, children: [run(ln.text)] });
    }
  });
  const doc = new Document({
    sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 900, right: 900 } } }, children: paragraphs }],
  });
  return Packer.toBuffer(doc);
}

// The contact line directly under the name is centered (it contains "|" separators).
const out0 = (t: string) => t.includes("|") && t.length < 200;

/** Built-in PDF fonts only cover WinAnsi, so drop characters outside it. */
export function sanitizeForPdf(s: string): string {
  return s
    .replace(/[\u2500-\u257F]/g, "-")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, "");
}

export function toPdf(text: string, kind: DocKind): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const f = FONT[kind];
    const regular = f.pdf === "Times" ? "Times-Roman" : "Helvetica";
    const bold = f.pdf === "Times" ? "Times-Bold" : "Helvetica-Bold";
    const doc = new PDFDocument({ size: "A4", margins: { top: 48, bottom: 48, left: 54, right: 54 } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    for (const ln of parseLines(sanitizeForPdf(text), kind)) {
      switch (ln.type) {
        case "name":
          doc.font(bold).fontSize(17).text(ln.text, { align: "center" }).moveDown(0.15);
          break;
        case "heading":
          doc.moveDown(0.5).font(bold).fontSize(f.size).text(ln.text);
          doc.moveTo(doc.page.margins.left, doc.y + 1).lineTo(doc.page.width - doc.page.margins.right, doc.y + 1).lineWidth(0.5).strokeColor("#888").stroke();
          doc.moveDown(0.35);
          break;
        case "bullet":
          doc.font(regular).fontSize(f.size).text("\u2022  " + ln.text, { indent: 6, paragraphGap: 1.5 });
          break;
        case "blank":
          doc.moveDown(0.4);
          break;
        default:
          doc.font(regular).fontSize(f.size).text(ln.text, { align: kind === "resume" && out0(ln.text) ? "center" : "left", paragraphGap: 1.5 });
      }
    }
    doc.end();
  });
}
