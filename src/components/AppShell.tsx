import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  LayoutDashboard,
  Plus,
  History,
  Settings as SettingsIcon,
  UtensilsCrossed,
  Inbox,
  Printer,
} from "lucide-react";
import { useDiagnostics } from "@/components/settings/ConnectionDoctor";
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
  const box = size === "sm" ? "h-9 w-9 rounded-sm" : "h-11 w-11 rounded-sm";
  if (settings.logoVersion) {
    return (
      <div
        className={`${box} bg-white flex items-center justify-center overflow-hidden shrink-0 ring-1 ring-[color:var(--gold)]/60`}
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
      className={`${box} border border-[color:var(--gold)]/70 flex items-center justify-center shrink-0`}
    >
      <UtensilsCrossed
        className={size === "sm" ? "h-4 w-4" : "h-5 w-5"}
        style={{ color: "var(--gold)" }}
      />
    </div>
  );
}

export function ConnectionBadge({ compact = false }: { compact?: boolean }) {
  const { status, devices } = useSync();
  const color =
    status === "online"
      ? "bg-[oklch(0.72_0.1_155)]"
      : status === "connecting"
        ? "bg-[color:var(--warning)] animate-pulse"
        : "bg-[oklch(0.62_0.17_25)]";
  const text =
    status === "online"
      ? `Ao vivo · ${devices.length} ${devices.length === 1 ? "aparelho" : "aparelhos"}`
      : status === "connecting"
        ? "Reconectando…"
        : "Sem conexão com o servidor";
  return (
    <span
      className={`inline-flex items-center gap-1.5 ${compact ? "text-[10px] uppercase tracking-[0.12em]" : "text-[11px] tracking-[0.04em]"} text-sidebar-foreground/60`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${color}`} />
      {text}
    </span>
  );
}

/** No computador do caixa: avisa quando algo impede os celulares de entrar. */
function NetworkAlert() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { data } = useDiagnostics();
  const w = data?.report.warnings.find((x) => x.level === "error");
  if (!w || path === "/configuracoes") return null;
  const short =
    w.code === "firewall"
      ? "O Firewall do Windows está impedindo os celulares de entrar."
      : w.code === "tethering"
        ? "Este computador está com internet de um celular pelo USB: os outros celulares não conseguem entrar."
        : "Este computador não está conectado à rede: os celulares não conseguem entrar.";
  return (
    <div className="no-print bg-[color:var(--warning)]/15 border-b border-[color:var(--warning)]/40 text-sm px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
      <span>{short}</span>
      <Link
        to="/configuracoes"
        search={{ aba: "aparelhos" }}
        hash="diagnostico"
        className="font-semibold underline underline-offset-2"
      >
        Resolver
      </Link>
    </div>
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
      <aside className="no-print hidden lg:flex w-68 shrink-0 bg-sidebar text-sidebar-foreground flex-col border-r border-sidebar-border sticky top-0 h-screen">
        <div className="px-6 pt-8 pb-7 border-b border-sidebar-border">
          <div className="flex items-center gap-3.5">
            <StoreMark />
            <div className="min-w-0">
              <div className="font-display text-[1.375rem] leading-tight truncate">
                {settings.storeName}
              </div>
              <ConnectionBadge />
            </div>
          </div>
        </div>
        <nav className="flex-1 py-5 space-y-0.5">
          {items.map((it) => {
            const active = path === it.to;
            const Icon = it.icon;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex items-center gap-3.5 pl-6 pr-4 py-3 border-l-2 text-[0.75rem] font-medium uppercase tracking-[0.14em] transition-colors ${
                  active
                    ? "border-[color:var(--gold)] bg-sidebar-accent text-sidebar-primary"
                    : "border-transparent text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <Icon className="h-[18px] w-[18px]" />
                {it.long}
              </Link>
            );
          })}
        </nav>
        <div className="px-6 py-4 text-[11px] tracking-[0.04em] text-sidebar-foreground/45 border-t border-sidebar-border flex items-center gap-2">
          <Printer className="h-3.5 w-3.5" />
          {printerOn ? "Impressão direta ativa" : "Impressão pelo navegador"}
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-x-hidden flex flex-col">
        {/* Topo — celular */}
        <header className="no-print lg:hidden sticky top-0 z-40 bg-sidebar text-sidebar-foreground border-b border-sidebar-border px-4 py-3 flex items-center gap-3">
          <StoreMark size="sm" />
          <div className="min-w-0">
            <div className="font-display text-lg truncate leading-tight">{settings.storeName}</div>
            <ConnectionBadge compact />
          </div>
        </header>

        <NetworkAlert />
        {status === "offline" && (
          <div className="no-print bg-destructive text-destructive-foreground text-sm px-4 py-2 text-center">
            Sem conexão com o computador do restaurante. As alterações não serão salvas até
            reconectar.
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
                className={`relative h-[63px] flex flex-col items-center justify-center gap-1 pt-0.5 text-[10px] font-medium uppercase tracking-[0.05em] transition ${
                  active ? "text-sidebar-primary" : "text-sidebar-foreground/55"
                }`}
              >
                <span
                  className={`absolute top-0 inset-x-4 h-0.5 transition ${active ? "bg-[color:var(--gold)]" : "bg-transparent"}`}
                />
                <Icon className="h-5 w-5" />
                {it.label}
              </Link>
            );
          })}
        </nav>
      </main>
    </div>
  );
}
