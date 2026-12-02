import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  LayoutDashboard,
  Plus,
  History,
  Settings as SettingsIcon,
  Sparkles,
  Inbox,
  Printer,
} from "lucide-react";
import { useSettings } from "@/lib/queries";
import { useSync } from "@/lib/sync";
import { setPageTitle } from "@/lib/theme";

const items = [
  { to: "/", label: "Nova", long: "Nova Comanda", icon: Plus },
  { to: "/abertas", label: "Abertas", long: "Abertas", icon: Inbox },
  { to: "/historico", label: "Histórico", long: "Histórico", icon: History },
  { to: "/dashboard", label: "Dashboard", long: "Dashboard", icon: LayoutDashboard },
  { to: "/configuracoes", label: "Config", long: "Configurações", icon: SettingsIcon },
] as const;

export function StoreMark({ size = "md" }: { size?: "sm" | "md" }) {
  const settings = useSettings();
  const box = size === "sm" ? "h-9 w-9 rounded-lg" : "h-10 w-10 rounded-xl";
  if (settings.logoVersion) {
    return (
      <div
        className={`${box} bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-[var(--shadow-glow)]`}
      >
        <img
          src={`/api/logo?v=${settings.logoVersion}`}
          alt=""
          className="max-h-full max-w-full object-contain"
        />
      </div>
    );
  }
  return (
    <div
      className={`${box} bg-gradient-to-br from-[var(--primary-glow)] to-[var(--primary)] flex items-center justify-center shadow-[var(--shadow-glow)] shrink-0`}
    >
      <Sparkles className={size === "sm" ? "h-4 w-4 text-white" : "h-5 w-5 text-white"} />
    </div>
  );
}

export function ConnectionBadge({ compact = false }: { compact?: boolean }) {
  const { status, devices } = useSync();
  const color =
    status === "online"
      ? "bg-emerald-400"
      : status === "connecting"
        ? "bg-amber-400 animate-pulse"
        : "bg-red-500";
  const text =
    status === "online"
      ? `Ao vivo · ${devices.length} ${devices.length === 1 ? "aparelho" : "aparelhos"}`
      : status === "connecting"
        ? "Reconectando…"
        : "Sem conexão com o servidor";
  return (
    <span
      className={`inline-flex items-center gap-1.5 ${compact ? "text-[10px] uppercase tracking-wide" : "text-xs"} text-sidebar-foreground/70`}
    >
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {text}
    </span>
  );
}

export function AppShell({ children, title }: { children: React.ReactNode; title?: string }) {
  const settings = useSettings();
  const { status } = useSync();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const printerOn = settings.printer.type !== "none";

  useEffect(() => setPageTitle(title, settings.storeName), [title, settings.storeName]);

  return (
    <div className="min-h-screen flex w-full">
      {/* Sidebar — desktop */}
      <aside className="no-print hidden lg:flex w-64 shrink-0 bg-sidebar text-sidebar-foreground flex-col border-r border-sidebar-border sticky top-0 h-screen">
        <div className="px-6 py-6 border-b border-sidebar-border">
          <div className="flex items-center gap-3">
            <StoreMark />
            <div className="min-w-0">
              <div className="font-display font-bold text-lg leading-tight truncate">
                {settings.storeName}
              </div>
              <ConnectionBadge />
            </div>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {items.map((it) => {
            const active = path === it.to;
            const Icon = it.icon;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-[var(--shadow-glow)]"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <Icon className="h-5 w-5" />
                {it.long}
              </Link>
            );
          })}
        </nav>
        <div className="p-4 text-xs text-sidebar-foreground/50 border-t border-sidebar-border flex items-center gap-2">
          <Printer className="h-3.5 w-3.5" />
          {printerOn ? "Impressão direta ativa" : "Impressão pelo navegador"}
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-x-hidden flex flex-col">
        {/* Topo — celular */}
        <header className="no-print lg:hidden sticky top-0 z-40 bg-sidebar text-sidebar-foreground border-b border-sidebar-border px-4 py-3 flex items-center gap-3 shadow-[var(--shadow-md)]">
          <StoreMark size="sm" />
          <div className="min-w-0">
            <div className="font-display font-bold text-base truncate leading-tight">
              {settings.storeName}
            </div>
            <ConnectionBadge compact />
          </div>
        </header>

        {status === "offline" && (
          <div className="no-print bg-destructive text-destructive-foreground text-sm px-4 py-2 text-center">
            Sem conexão com o computador da loja. As alterações não serão salvas até reconectar.
          </div>
        )}

        <div className="flex-1 pb-20 lg:pb-0">{children}</div>

        {/* Navegação — celular */}
        <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 bg-sidebar text-sidebar-foreground border-t border-sidebar-border grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
          {items.map((it) => {
            const active = path === it.to;
            const Icon = it.icon;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition ${
                  active ? "text-white" : "text-sidebar-foreground/60"
                }`}
              >
                <div
                  className={`h-9 w-10 rounded-xl flex items-center justify-center transition ${active ? "bg-gradient-to-br from-[var(--primary-glow)] to-[var(--primary)] shadow-[var(--shadow-glow)]" : ""}`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </div>
                {it.label}
              </Link>
            );
          })}
        </nav>
      </main>
    </div>
  );
}
