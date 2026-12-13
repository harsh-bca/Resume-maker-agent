import { useState } from "react";
import { api } from "../api";
import { Btn, inputCls } from "../components/ui";

export default function Login({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  async function submit() {
    try { await api("/auth/login", { body: { password: pw } }); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not sign in."); }
  }
  return (
    <div className="grid h-full place-items-center p-6">
      <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-6">
        <h1 className="font-display text-2xl font-bold">ApplyAI</h1>
        <p className="mb-4 mt-1 text-sm text-muted">Enter the app password to continue.</p>
        <input className={inputCls} type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} aria-label="Password" />
        {err && <p className="mt-2 text-sm text-missing" role="alert">{err}</p>}
        <Btn variant="primary" className="mt-4 w-full" onClick={submit} disabled={!pw}>Sign in</Btn>
      </div>
    </div>
  );
}
