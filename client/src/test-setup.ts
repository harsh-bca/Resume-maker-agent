// The UI smoke test talks to a real running server. jsdom has no base URL for fetch, so prefix it.
const base = process.env.API_BASE ?? "";
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(typeof input === "string" && input.startsWith("/") ? base + input : input, init)) as typeof fetch;
