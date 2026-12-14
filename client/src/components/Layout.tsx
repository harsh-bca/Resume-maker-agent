import { BookMarked, FileSearch, KanbanSquare, LogOut, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";

const NAV = [
  { to: "/", label: "Tailor", icon: FileSearch },
  { to: "/library", label: "Resume library", icon: BookMarked },
  { to: "/tracker", label: "Tracker", icon: KanbanSquare },
  { to: "/profile", label: "Profile", icon: UserRound },
];

export function Layout({ children, onLogout }: { children: ReactNode; onLogout?: () => void }) {
  const [loc] = useLocation();
  const active = (to: string) => (to === "/" ? loc === "/" : loc.startsWith(to));
  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-line bg-surface md:flex">
        <div className="px-5 pb-6 pt-6 font-display text-xl font-bold tracking-tight">ApplyAI</div>
        <nav className="flex flex-1 flex-col gap-0.5 px-3">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link key={to} href={to} className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${active(to) ? "bg-accent-soft text-accent-ink" : "text-muted hover:bg-ink/5 hover:text-ink"}`} aria-current={active(to) ? "page" : undefined}>
              <Icon size={17} /> {label}
            </Link>
          ))}
        </nav>
        {onLogout && (
          <button onClick={onLogout} className="m-3 flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted hover:bg-ink/5 hover:text-ink"><LogOut size={17} /> Sign out</button>
        )}
      </aside>
      <main className="min-h-0 flex-1 overflow-y-auto pb-16 md:pb-0">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface md:hidden" aria-label="Main">
        {NAV.map(({ to, label, icon: Icon }) => (
          <Link key={to} href={to} className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active(to) ? "text-accent-ink" : "text-muted"}`}>
            <Icon size={18} /> {label.replace("Resume library", "Library")}
          </Link>
        ))}
      </nav>
    </div>
  );
}
