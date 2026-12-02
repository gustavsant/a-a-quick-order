import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { AccessEntry, NetworkReport, PhoneCheck } from "../../../server/diagnostics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { useBootstrap } from "@/lib/queries";
import type { ServerInfo } from "@/lib/types";

export interface DiagnosticsData {
  report: NetworkReport;
  info: ServerInfo;
  access: (AccessEntry & { live: boolean })[];
}

/** Diagnóstico de conexão (só responde no computador-servidor). */
export function useDiagnostics(opts: { poll?: boolean; enabled?: boolean } = {}) {
  const { data: boot } = useBootstrap();
  return useQuery({
    queryKey: ["diagnostics"],
    queryFn: () => api<DiagnosticsData>("/api/diagnostics", { timeout: 30_000 }),
    enabled: !!boot?.isServer && opts.enabled !== false,
    refetchInterval: opts.poll ? 4000 : 300_000,
    staleTime: 3000,
  });
}

const KIND_LABEL: Record<string, string> = {
  wifi: "Wi-Fi",
  ethernet: "Cabo",
  tethering: "Celular no USB (ancoragem)",
  vpn: "VPN / virtual",
  other: "Rede",
};

const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  return `às ${new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};

type Tone = "ok" | "warn" | "error" | "muted";
const TONE: Record<Tone, string> = {
  ok: "text-[color:var(--success)]",
  warn: "text-[color:var(--warning)]",
  error: "text-destructive",
  muted: "text-muted-foreground",
};

function Check({
  tone,
  title,
  children,
  action,
}: {
  tone: Tone;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  const Icon = tone === "ok" ? CheckCircle2 : tone === "error" ? XCircle : AlertTriangle;
  return (
    <li className="flex gap-3 py-3">
      <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${TONE[tone]}`} />
      <div className="flex-1 min-w-0 text-sm">
        <div className="font-medium">{title}</div>
        {children && <div className="text-muted-foreground mt-0.5">{children}</div>}
        {action && <div className="mt-2">{action}</div>}
      </div>
    </li>
  );
}

/** Em que ponto o celular parou. */
function stage(e: DiagnosticsData["access"][number]): { tone: Tone; text: string } {
  if (e.live) return { tone: "ok", text: "Conectado ao vivo" };
  if (e.error && (!e.appAt || e.error.at >= e.appAt))
    return { tone: "error", text: `Erro no navegador: ${e.error.message}` };
  if (e.pinAt && (!e.appAt || e.pinAt >= e.appAt)) return { tone: "warn", text: "Parou no PIN" };
  if (e.appAt) return { tone: "muted", text: `Abriu o sistema · saiu ${ago(e.lastAt)}` };
  if (e.pageAt)
    return {
      tone: "error",
      text: "Carregou a página, mas o sistema não iniciou (navegador antigo ou página travada)",
    };
  return { tone: "muted", text: "Chegou no computador" };
}

function AccessList({ access }: { access: DiagnosticsData["access"] }) {
  if (!access.length)
    return (
      <p className="text-sm text-muted-foreground py-3">
        Nenhum celular tentou entrar ainda. Abra o endereço em um celular: ele aparece aqui na hora,
        mesmo que a página não abra.
      </p>
    );
  return (
    <ul className="divide-y rounded-sm border">
      {access.map((e) => {
        const st = stage(e);
        return (
          <li key={e.ip} className="p-3 flex gap-3 items-start">
            <span
              className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${e.live ? "bg-emerald-500" : st.tone === "error" ? "bg-destructive" : "bg-muted-foreground/40"}`}
            />
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-medium truncate">
                {e.name ?? e.client}{" "}
                <span className="font-normal text-muted-foreground">· {e.ip}</span>
              </div>
              {e.name && <div className="text-xs text-muted-foreground truncate">{e.client}</div>}
              <div className={`text-xs mt-0.5 ${TONE[st.tone]}`}>{st.text}</div>
              {e.outdated && (
                <div className="text-xs mt-0.5 text-[color:var(--warning)]">⚠ {e.outdated}</div>
              )}
            </div>
            <span className="text-xs text-muted-foreground shrink-0">{ago(e.lastAt)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function verdictText(r: PhoneCheck, url?: string): { tone: Tone; title: string; text: string } {
  const open = url ? ` Abra no celular: ${url}` : "";
  switch (r.verdict) {
    case "invalid":
      return {
        tone: "warn",
        title: "IP inválido",
        text: "Digite um IP como 192.168.0.23 (veja abaixo onde encontrar no celular).",
      };
    case "self":
      return {
        tone: "warn",
        title: "Esse é o IP deste computador",
        text: "Digite o IP do celular, que aparece nos ajustes de Wi-Fi dele.",
      };
    case "other-network":
      return {
        tone: "error",
        title: "O celular está em outra rede",
        text: `O celular (${r.ip}) não está na mesma rede do computador (${r.pcNetwork ?? "?"}). Conecte o celular no mesmo Wi-Fi do computador. Se o nome do Wi-Fi é o mesmo, pode ser a rede de visitantes ("guest") ou outro roteador/repetidor: use a rede principal.`,
      };
    case "reached":
      return {
        tone: "ok",
        title: "Esse celular já chegou no computador",
        text: `A rede está funcionando (${r.seen?.client ?? "celular"}). Veja na lista abaixo até onde ele foi.`,
      };
    case "reachable":
      return {
        tone: r.firewallBlocked ? "error" : "warn",
        title: "O computador enxerga o celular",
        text: r.firewallBlocked
          ? 'A rede está ok, mas o Firewall do Windows está barrando os celulares. Clique em "Liberar no firewall" acima.'
          : `A rede está ok, mas esse celular ainda não abriu o sistema.${open}. Se não abrir: desligue os dados móveis e a VPN do celular e tente de novo.`,
      };
    case "silent":
      return {
        tone: "warn",
        title: "O celular está na rede, mas não respondeu",
        text: `É comum em iPhone com a tela apagada.${open} — se ele aparecer na lista abaixo, está tudo certo. Se não aparecer, o roteador pode estar isolando os aparelhos (veja o Plano B).`,
      };
    case "unreachable":
      return {
        tone: "error",
        title: "O computador não encontrou esse celular",
        text: "Confira o IP, deixe a tela do celular ligada e teste de novo. Se continuar, o roteador está separando os aparelhos (Wi-Fi de visitantes ou “isolamento de clientes”): veja o Plano B abaixo.",
      };
  }
}

function PhoneTester({ url }: { url?: string }) {
  const [ip, setIp] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PhoneCheck | null>(null);
  const [help, setHelp] = useState(false);

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      setResult(
        await api<PhoneCheck>("/api/diagnostics/phone", {
          method: "POST",
          body: { ip: ip.trim() },
          timeout: 20_000,
        }),
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const v = result && verdictText(result, url);
  return (
    <div className="space-y-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (ip.trim()) void test();
        }}
      >
        <Input
          className="h-10 max-w-48"
          inputMode="decimal"
          placeholder="IP do celular"
          value={ip}
          onChange={(e) => setIp(e.target.value.replace(/[^\d.]/g, ""))}
        />
        <Button type="submit" variant="outline" disabled={busy || !ip.trim()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}{" "}
          Testar
        </Button>
      </form>
      <button
        type="button"
        className="text-xs text-muted-foreground underline underline-offset-2"
        onClick={() => setHelp((h) => !h)}
      >
        Onde vejo o IP do celular?
      </button>
      {help && (
        <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4">
          <li>
            <strong>iPhone:</strong> Ajustes → Wi-Fi → toque no (i) ao lado da rede → Endereço IP.
          </li>
          <li>
            <strong>Android:</strong> Configurações → Wi-Fi → toque na rede (ou na engrenagem) →
            Endereço IP (às vezes em “Avançado”).
          </li>
        </ul>
      )}
      {v && (
        <div className="flex gap-2.5 rounded-sm border p-3 text-sm">
          {v.tone === "ok" ? (
            <CheckCircle2 className={`h-5 w-5 shrink-0 ${TONE.ok}`} />
          ) : v.tone === "error" ? (
            <XCircle className={`h-5 w-5 shrink-0 ${TONE.error}`} />
          ) : (
            <AlertTriangle className={`h-5 w-5 shrink-0 ${TONE.warn}`} />
          )}
          <div>
            <div className="font-medium">{v.title}</div>
            <div className="text-muted-foreground mt-0.5">{v.text}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function PlanB() {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-sm border">
      <button
        type="button"
        className="w-full flex items-center justify-between gap-2 p-3 text-sm font-medium text-left"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        Plano B: o Wi-Fi não deixa os aparelhos se verem
        <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="px-3 pb-3 text-sm text-muted-foreground space-y-2">
          <p>
            Alguns roteadores (principalmente Wi-Fi de visitantes, de hotel ou de operadora) isolam
            os aparelhos: cada um só acessa a internet, não os outros. Nesse caso:
          </p>
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>
              Conecte computador e celulares na <strong>rede principal</strong> (não na de
              visitantes/“guest”).
            </li>
            <li>
              No roteador, desligue a opção <strong>“Isolamento de AP / Client isolation”</strong>.
            </li>
            <li>
              <strong>Hotspot do próprio computador</strong> (precisa de Wi-Fi no computador):
              Configurações do Windows → Rede e Internet → Hotspot móvel → Ativar. Conecte os
              celulares nessa rede e use o endereço que aparecer aqui (normalmente
              http://192.168.137.1). Funciona até com a internet vindo de um celular no USB.
            </li>
            <li>
              Um roteador simples, mesmo sem internet: ligue o computador nele pelo cabo e os
              celulares no Wi-Fi dele.
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}

/** Painel do computador-servidor: por que os celulares não conectam e como resolver. */
export function ConnectionDoctor() {
  const { data, isLoading, isFetching } = useDiagnostics({ poll: true });
  const qc = useQueryClient();
  const [fixing, setFixing] = useState(false);

  if (isLoading || !data)
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Verificando a rede…
      </div>
    );

  const { report, info, access } = data;
  const primary = report.addresses[0];
  const url = info.urls[0];
  const fw = report.firewall;

  async function fixFirewall() {
    setFixing(true);
    toast.info('Clique em "Sim" na janela do Windows que vai abrir.', { duration: 8000 });
    try {
      const r = await api<{ ok: boolean; message: string }>("/api/diagnostics/firewall", {
        method: "POST",
        timeout: 150_000,
      });
      if (r.ok) toast.success(r.message);
      else toast.error(r.message, { duration: 10_000 });
      await qc.invalidateQueries({ queryKey: ["diagnostics"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setFixing(false);
    }
  }

  const tethered = report.warnings.some((w) => w.code === "tethering");
  const others = report.warnings.filter(
    (w) => !["tethering", "firewall", "no-network"].includes(w.code),
  );

  return (
    <div className="space-y-5">
      <ul className="divide-y -mt-3">
        {!primary ? (
          <Check tone="error" title="Sem rede">
            {report.warnings.find((w) => w.code === "no-network")?.text}
          </Check>
        ) : (
          <Check
            tone={tethered ? "error" : "ok"}
            title={`${KIND_LABEL[primary.kind] ?? "Rede"}${report.networkName ? ` “${report.networkName}”` : ""} · ${primary.address}`}
          >
            {tethered
              ? report.warnings.find((w) => w.code === "tethering")?.text
              : "Os celulares precisam estar nesta mesma rede."}
          </Check>
        )}
        {fw.status !== "not-windows" && (
          <Check
            tone={fw.status === "ok" ? "ok" : fw.status === "blocked" ? "error" : "warn"}
            title={
              fw.status === "ok"
                ? "Firewall do Windows liberado"
                : fw.status === "blocked"
                  ? "Firewall do Windows bloqueando os celulares"
                  : "Não foi possível verificar o firewall"
            }
            action={
              fw.status !== "ok" ? (
                <Button size="sm" onClick={fixFirewall} disabled={fixing}>
                  {fixing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}{" "}
                  Liberar no firewall
                </Button>
              ) : undefined
            }
          >
            {fw.status === "blocked"
              ? `${fw.detail ?? ""}. O Windows vai pedir permissão de administrador.`
              : fw.status === "unknown"
                ? "Se os celulares não conectam, clique para liberar (o Windows pede permissão)."
                : fw.category === "Public"
                  ? "Rede marcada como pública, mas o sistema está liberado."
                  : undefined}
          </Check>
        )}
        {info.mdnsUrl && (
          <Check tone="ok" title={`Endereço fixo: ${info.mdnsUrl.replace("http://", "")}`}>
            Funciona no iPhone e em computadores, mesmo se o IP mudar. Bom para salvar na tela de
            início.
          </Check>
        )}
        {others.map((w) => (
          <Check
            key={w.code}
            tone={w.level === "error" ? "error" : w.level === "warn" ? "warn" : "muted"}
            title={w.level === "info" ? "Observação" : "Atenção"}
          >
            {w.text}
          </Check>
        ))}
      </ul>

      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h4 className="text-sm font-semibold flex items-center gap-2">
            <Wifi className="h-4 w-4 text-[color:var(--gold)]" /> Quem tentou entrar
          </h4>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void api<DiagnosticsData>("/api/diagnostics?refresh", { timeout: 30_000 })
                .then((d) => qc.setQueryData(["diagnostics"], d))
                .catch((e) => toast.error(errorMessage(e)))
            }
            disabled={isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Verificar de
            novo
          </Button>
        </div>
        <AccessList access={access} />
        <p className="text-xs text-muted-foreground mt-2">
          Se um celular <strong>não aparece</strong> nesta lista, ele não está chegando no
          computador: é a rede (outro Wi-Fi, dados móveis ou VPN ligados, roteador isolando) ou o
          firewall. Se aparece mas não conecta, o problema é no celular (veja o aviso dele).
        </p>
      </div>

      <div>
        <h4 className="text-sm font-semibold flex items-center gap-2 mb-2">
          <ShieldAlert className="h-4 w-4 text-[color:var(--gold)]" /> Testar um celular
        </h4>
        <PhoneTester url={url} />
      </div>

      <PlanB />
    </div>
  );
}
