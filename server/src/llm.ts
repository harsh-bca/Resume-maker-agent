import { cfg } from "./config";
import { SseParser } from "../../shared/sse";

export type LlmErrorKind =
  | "missing_key"
  | "bad_key"
  | "model_not_found"
  | "too_large"
  | "rate_limited"
  | "upstream"
  | "network";

export class LlmError extends Error {
  constructor(public kind: LlmErrorKind, message: string) {
    super(message);
  }
}

/** Pull the text delta out of one OpenAI-style streaming payload. */
export function extractDelta(payload: string): string {
  let parsed: { choices?: Array<{ delta?: { content?: unknown } }>; error?: { message?: string } };
  try {
    parsed = JSON.parse(payload);
  } catch {
    return "";
  }
  if (parsed.error) throw new LlmError("upstream", parsed.error.message ?? "Provider returned an error");
  const text = parsed.choices?.[0]?.delta?.content;
  return typeof text === "string" ? text : "";
}

function providerMessage(body: string): string {
  try {
    const j = JSON.parse(body);
    const m = j?.error?.message ?? j?.message;
    if (typeof m === "string") return m.slice(0, 160);
  } catch {
    /* not JSON */
  }
  return body.replace(/\s+/g, " ").trim().slice(0, 160);
}

/** Safe description of the configured key (first 4 characters and length only) for debugging. */
export function keyHint(key: string): string {
  return key ? `The key the server sees starts with "${key.slice(0, 4)}" and is ${key.length} characters long.` : "The server sees no key.";
}

export function classifyFailure(status: number, body: string, key: string = cfg.llmApiKey): LlmError | null {
  const b = body.toLowerCase();
  if (status === 401 || status === 403) {
    const detail = providerMessage(body);
    return new LlmError(
      "bad_key",
      `The provider rejected the request (HTTP ${status}${detail ? `: ${detail}` : ""}). ${keyHint(key)} Re-paste LLM_API_KEY in Render with no spaces or quotes, or create a new key.`,
    );
  }
  if (status === 404 || b.includes("model_not_found") || b.includes("does not exist"))
    return new LlmError("model_not_found", "A configured model was not found. Update LLM_MODELS with IDs from your provider's live model list.");
  if (status === 413 || b.includes("request too large") || b.includes("context length") || b.includes("too large"))
    return new LlmError("too_large", "The request was too large for the model or your tokens-per-minute budget. Use a shorter job description or lower max tokens.");
  if (status === 429 || b.includes("rate_limit")) return new LlmError("rate_limited", "Rate limit reached on all models. Wait a minute and try again.");
  if (status >= 500) return new LlmError("upstream", `The LLM provider had a server error (HTTP ${status}).`);
  return null; // hard error: caller stops
}

export interface ChatOptions {
  system: string;
  user: string;
  maxTokens: number;
  signal?: AbortSignal;
}

/** Streams text chunks, falling back through cfg.llmModels on recoverable failures. */
export async function* streamChat(opts: ChatOptions): AsyncGenerator<string> {
  if (!cfg.llmApiKey)
    throw new LlmError("missing_key", "LLM_API_KEY is not set. Add your API key to the server environment variables.");

  let last: LlmError | null = null;

  for (const model of cfg.llmModels) {
    const signal = opts.signal
      ? AbortSignal.any([opts.signal, AbortSignal.timeout(cfg.llmTimeoutMs)])
      : AbortSignal.timeout(cfg.llmTimeoutMs);

    let res: Response;
    try {
      res = await fetch(`${cfg.llmBaseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.llmApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: true,
          max_tokens: opts.maxTokens,
          messages: [
            { role: "system", content: opts.system },
            { role: "user", content: opts.user },
          ],
        }),
        signal,
      });
    } catch (err) {
      if (opts.signal?.aborted) return;
      last = new LlmError("network", `Could not reach the LLM provider: ${err instanceof Error ? err.message : err}`);
      continue;
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const failure = classifyFailure(res.status, body);
      if (!failure) throw new LlmError("upstream", `LLM error HTTP ${res.status}: ${body.slice(0, 200)}`);
      if (failure.kind === "bad_key") throw failure;
      last = failure;
      continue;
    }
    if (!res.body) {
      last = new LlmError("upstream", "The LLM provider returned no response body.");
      continue;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    let yielded = false;
    let finished = false;
    try {
      while (!finished) {
        const { value, done } = await reader.read();
        const payloads = done ? parser.flush() : parser.push(decoder.decode(value, { stream: true }));
        for (const p of payloads) {
          if (p === "[DONE]") {
            finished = true;
            break;
          }
          const text = extractDelta(p);
          if (text) {
            yielded = true;
            yield text;
          }
        }
        if (done) break;
      }
      return;
    } catch (err) {
      if (opts.signal?.aborted) return;
      if (yielded) throw new LlmError("upstream", `The stream was interrupted: ${err instanceof Error ? err.message : err}`);
      last = err instanceof LlmError ? err : new LlmError("network", err instanceof Error ? err.message : String(err));
    } finally {
      reader.cancel().catch(() => {});
    }
  }

  throw last ?? new LlmError("upstream", "No models are configured (LLM_MODELS).");
}
