/**
 * Incremental parser for Server-Sent Events `data:` lines.
 *
 * Network chunks can end in the middle of a line, so we buffer and only emit
 * complete lines. The original app split every chunk on "\n" directly, which
 * silently dropped text whenever a `data:` line was cut in half.
 */
export class SseParser {
  private buf = "";

  /** Feed a decoded text chunk; returns the payloads of all complete `data:` lines. */
  push(chunk: string): string[] {
    this.buf += chunk;
    const out: string[] = [];
    let idx: number;
    while ((idx = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, idx).replace(/\r$/, "");
      this.buf = this.buf.slice(idx + 1);
      const payload = dataPayload(line);
      if (payload !== null) out.push(payload);
    }
    return out;
  }

  /** Call when the stream ends to emit a final unterminated line, if any. */
  flush(): string[] {
    const rest = this.buf.replace(/\r$/, "");
    this.buf = "";
    const payload = dataPayload(rest);
    return payload === null ? [] : [payload];
  }
}

function dataPayload(line: string): string | null {
  if (!line.startsWith("data:")) return null;
  return line.slice(5).replace(/^ /, "");
}
