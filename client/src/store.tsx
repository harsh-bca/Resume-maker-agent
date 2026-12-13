import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SseParser } from "../../shared/sse";
import { type AgentKey, type Analysis } from "./api";

export interface StreamState {
  text: string;
  meta: Analysis | null;
  status: "idle" | "running" | "done" | "error";
  error: string | null;
}
const IDLE: StreamState = { text: "", meta: null, status: "idle", error: null };

function useAgentStream(url: string) {
  const [state, setState] = useState<StreamState>(IDLE);
  const abort = useRef<AbortController | null>(null);

  const stop = useCallback(() => abort.current?.abort(), []);

  const start = useCallback(
    async (body: Record<string, unknown>) => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      setState({ text: "", meta: null, status: "running", error: null });

      let text = "";
      let meta: Analysis | null = null;
      let error: string | null = null;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify(body),
          signal: ac.signal,
        });
        if (res.status === 401) window.dispatchEvent(new Event("auth-required"));
        if (!res.ok || !res.body) {
          let msg = `Request failed (${res.status})`;
          try { msg = (await res.json()).error ?? msg; } catch { /* ignore */ }
          throw new Error(msg);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = new SseParser();
        const handle = (payload: string) => {
          let evt: { content?: string; meta?: Analysis; error?: { message: string }; done?: boolean };
          try { evt = JSON.parse(payload); } catch { return; }
          if (evt.content) { text += evt.content; setState((s) => ({ ...s, text })); }
          if (evt.meta) { meta = evt.meta; setState((s) => ({ ...s, meta })); }
          if (evt.error) error = evt.error.message;
        };
        for (;;) {
          const { value, done } = await reader.read();
          (done ? parser.flush() : parser.push(decoder.decode(value, { stream: true }))).forEach(handle);
          if (done) break;
        }
        setState({ text, meta, status: error ? "error" : "done", error });
      } catch (err) {
        if (ac.signal.aborted) setState({ text, meta, status: text ? "done" : "idle", error: null });
        else setState({ text, meta, status: "error", error: err instanceof Error ? err.message : "Something went wrong." });
      }
    },
    [url],
  );

  const reset = useCallback(() => { abort.current?.abort(); setState(IDLE); }, []);
  return { state, start, stop, reset };
}

interface Toast { id: number; text: string; tone: "ok" | "error" }

interface Store {
  jobTitle: string; setJobTitle: (v: string) => void;
  company: string; setCompany: (v: string) => void;
  jobLink: string; setJobLink: (v: string) => void;
  jdText: string; setJdText: (v: string) => void;
  baseResumeId: number | null; setBaseResumeId: (v: number | null) => void;
  savedResumeId: number | null; setSavedResumeId: (v: number | null) => void;
  agents: Record<AgentKey, StreamState>;
  runAgent: (key: AgentKey) => Promise<void>;
  stopAgent: (key: AgentKey) => void;
  resetAll: () => void;
  notify: (text: string, tone?: "ok" | "error") => void;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
};

// Per-viewer convenience only: remember an unsent draft. Storage can be unavailable, so always guard.
const draft = {
  get: (k: string) => { try { return localStorage.getItem("applyai:" + k) ?? ""; } catch { return ""; } },
  set: (k: string, v: string) => { try { localStorage.setItem("applyai:" + k, v); } catch { /* ignore */ } },
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [jobTitle, setJobTitle] = useState(() => draft.get("jobTitle"));
  const [company, setCompany] = useState(() => draft.get("company"));
  const [jobLink, setJobLink] = useState(() => draft.get("jobLink"));
  const [jdText, setJdText] = useState(() => draft.get("jdText"));
  const [baseResumeId, setBaseResumeId] = useState<number | null>(null);
  const [savedResumeId, setSavedResumeId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => { draft.set("jobTitle", jobTitle); draft.set("company", company); draft.set("jobLink", jobLink); draft.set("jdText", jdText); }, [jobTitle, company, jobLink, jdText]);

  const a1 = useAgentStream("/api/agents/analyze");
  const a2 = useAgentStream("/api/agents/cover-letter");
  const a3 = useAgentStream("/api/agents/email");
  const a4 = useAgentStream("/api/agents/interview");
  const streams = { analyze: a1, "cover-letter": a2, email: a3, interview: a4 };

  const notify = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const value = useMemo<Store>(() => ({
    jobTitle, setJobTitle, company, setCompany, jobLink, setJobLink, jdText, setJdText,
    baseResumeId, setBaseResumeId, savedResumeId, setSavedResumeId,
    agents: { analyze: a1.state, "cover-letter": a2.state, email: a3.state, interview: a4.state },
    runAgent: async (key) => {
      if (jdText.trim().length < 40) { notify("Paste the full job description first.", "error"); return; }
      const body: Record<string, unknown> = { jdText, jobTitle: jobTitle || undefined, company: company || undefined };
      if (key === "analyze") { if (baseResumeId) body.baseResumeId = baseResumeId; setSavedResumeId(null); }
      else {
        const tailored = a1.state.meta?.resume;
        if (tailored) body.resumeText = tailored; else if (baseResumeId) body.baseResumeId = baseResumeId;
      }
      await streams[key].start(body);
    },
    stopAgent: (key) => streams[key].stop(),
    resetAll: () => { a1.reset(); a2.reset(); a3.reset(); a4.reset(); setSavedResumeId(null); },
    notify,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [jobTitle, company, jobLink, jdText, baseResumeId, savedResumeId, a1.state, a2.state, a3.state, a4.state, notify]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="fixed bottom-20 md:bottom-6 right-4 z-50 flex flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`rounded-md px-4 py-2.5 text-sm shadow-lg max-w-sm ${t.tone === "error" ? "bg-missing text-white" : "bg-ink text-white"}`}>{t.text}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
