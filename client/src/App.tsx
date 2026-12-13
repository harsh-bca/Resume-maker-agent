import { useCallback, useEffect, useState } from "react";
import { Route, Switch } from "wouter";
import { api } from "./api";
import { Layout } from "./components/Layout";
import { Spinner } from "./components/ui";
import Analyzer from "./pages/Analyzer";
import Library from "./pages/Library";
import Login from "./pages/Login";
import Profile from "./pages/Profile";
import Tracker from "./pages/Tracker";
import { StoreProvider } from "./store";

export default function App() {
  const [auth, setAuth] = useState<{ authRequired: boolean; ok: boolean } | null>(null);

  const check = useCallback(() => { api<{ authRequired: boolean; ok: boolean }>("/auth/me").then(setAuth).catch(() => setAuth({ authRequired: false, ok: true })); }, []);
  useEffect(() => {
    check();
    const onAuth = () => setAuth({ authRequired: true, ok: false });
    window.addEventListener("auth-required", onAuth);
    return () => window.removeEventListener("auth-required", onAuth);
  }, [check]);

  if (!auth) return <div className="grid h-full place-items-center text-muted"><Spinner /></div>;
  if (!auth.ok) return <Login onDone={check} />;

  return (
    <StoreProvider>
      <Layout onLogout={auth.authRequired ? async () => { await api("/auth/logout", { body: {} }); check(); } : undefined}>
        <Switch>
          <Route path="/" component={Analyzer} />
          <Route path="/library" component={Library} />
          <Route path="/tracker" component={Tracker} />
          <Route path="/profile" component={Profile} />
          <Route><p className="p-8 text-muted">That page does not exist.</p></Route>
        </Switch>
      </Layout>
    </StoreProvider>
  );
}
