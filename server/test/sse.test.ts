import { test } from "node:test";
import assert from "node:assert/strict";
import { SseParser } from "../../shared/sse";
import { extractDelta, classifyFailure } from "../src/llm";

test("SseParser reassembles a data line split across chunks", () => {
  const p = new SseParser();
  const line = 'data: {"content":"hello world"}\n\n';
  const out: string[] = [];
  for (const piece of [line.slice(0, 9), line.slice(9, 20), line.slice(20)]) out.push(...p.push(piece));
  assert.deepEqual(out, ['{"content":"hello world"}']);
});

test("SseParser handles CRLF, comments and multiple events in one chunk", () => {
  const p = new SseParser();
  const out = p.push(': ping\r\n\r\ndata: one\r\n\r\ndata: two\n\n');
  assert.deepEqual(out, ["one", "two"]);
});

test("SseParser.flush emits a final unterminated line", () => {
  const p = new SseParser();
  assert.deepEqual(p.push("data: tail"), []);
  assert.deepEqual(p.flush(), ["tail"]);
});

test("extractDelta reads content, ignores reasoning/empty deltas, throws on provider error", () => {
  assert.equal(extractDelta('{"choices":[{"delta":{"content":"Hi"}}]}'), "Hi");
  assert.equal(extractDelta('{"choices":[{"delta":{"reasoning":"thinking"}}]}'), "");
  assert.equal(extractDelta("not json"), "");
  assert.throws(() => extractDelta('{"error":{"message":"boom"}}'), /boom/);
});

test("classifyFailure maps provider failures to actionable kinds", () => {
  assert.equal(classifyFailure(401, "")?.kind, "bad_key");
  assert.equal(classifyFailure(404, "model_not_found")?.kind, "model_not_found");
  assert.equal(classifyFailure(413, "Request too large")?.kind, "too_large");
  assert.equal(classifyFailure(429, "rate_limit_exceeded")?.kind, "rate_limited");
  assert.equal(classifyFailure(503, "")?.kind, "upstream");
  assert.equal(classifyFailure(400, "bad request"), null);
});
