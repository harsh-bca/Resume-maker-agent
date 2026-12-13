import type { DocKind } from "../api";

const FONTS: Record<DocKind, string> = {
  resume: "'Times New Roman', Times, serif",
  letter: "Calibri, Carlito, sans-serif",
  email: "Arial, Helvetica, sans-serif",
  report: "Calibri, Carlito, sans-serif",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Copy as rich HTML (pastes into Word/Gmail with the right font) with a plain-text fallback. */
export async function copyRich(text: string, kind: DocKind): Promise<void> {
  const html = `<div style="font-family:${FONTS[kind]};font-size:11pt">${text
    .split("\n")
    .map((l) => `<p style="margin:0">${l.trim() ? esc(l) : "&nbsp;"}</p>`)
    .join("")}</div>`;
  try {
    if (navigator.clipboard && "ClipboardItem" in window) {
      await navigator.clipboard.write([
        new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) }),
      ]);
      return;
    }
  } catch { /* fall through to plain text */ }
  await navigator.clipboard.writeText(text);
}
