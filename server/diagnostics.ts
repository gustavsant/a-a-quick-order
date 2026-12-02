/**
 * Diagnóstico de conexão dos celulares.
 *
 * - Registro de acessos: quem chegou no servidor, e até onde (abriu a página,
 *   iniciou o sistema, ficou conectado ao vivo, parou no PIN, deu erro).
 *   Se o celular nem aparece aqui, o problema está na rede, não no sistema.
 * - Teste de um celular pelo IP: mesma rede? o computador alcança? (ping/ARP)
 * - Windows: firewall bloqueando o Node, rede marcada como pública, placa
 *   que é na verdade um celular no USB (ancoragem). Com um clique o firewall
 *   é liberado (pede permissão de administrador).
 */
import { execFile } from "node:child_process";
import os from "node:os";
import type { IncomingMessage } from "node:http";
import { classifyAdapter, isIPv4, lanAddresses, sameSubnet, subnetLabel } from "./net";
import type { LanAddress } from "./net";

// ------------------------------------------------------------ navegador
export interface ClientInfo {
  /** "iPhone · iOS 17.4 · Safari" */
  label: string;
  /** aviso quando o navegador é velho demais para o sistema */
  outdated?: string;
}

const UNKNOWN = "Aparelho";

/** Descreve o aparelho e o navegador a partir do User-Agent. */
export function describeClient(ua: string): ClientInfo {
  const parts: string[] = [];
  let outdated: string | undefined;
  const ios = ua.match(/(?:iPhone|iPad|iPod).*? OS (\d+)[_.](\d+)/);
  const android = ua.match(/Android (\d+(?:\.\d+)?)/);
  if (ios) {
    parts.push(/iPad/.test(ua) ? "iPad" : "iPhone", `iOS ${ios[1]}.${ios[2]}`);
    const v = Number(ios[1]) + Number(ios[2]) / 100;
    if (v < 16.04)
      outdated = `iOS ${ios[1]}.${ios[2]} é antigo: o sistema precisa do iOS 16.4 ou mais novo`;
  } else if (/Macintosh/.test(ua) && /Mobile\//.test(ua)) parts.push("iPad");
  else if (android) parts.push("Android", android[1]);
  else if (/Windows/.test(ua)) parts.push("Windows");
  else if (/Mac OS X/.test(ua)) parts.push("Mac");
  else if (/Linux/.test(ua)) parts.push("Linux");

  const browser =
    ua.match(/(EdgiOS|EdgA|Edg)\/(\d+)/) ??
    ua.match(/(SamsungBrowser)\/(\d+)/) ??
    ua.match(/(CriOS)\/(\d+)/) ??
    ua.match(/(FxiOS|Firefox)\/(\d+)/) ??
    ua.match(/(OPR|OPiOS)\/(\d+)/) ??
    ua.match(/(Chrome)\/(\d+)/) ??
    ua.match(/Version\/(\d+)[\d.]*.*(Safari)/);
  if (browser) {
    const names: Record<string, string> = {
      EdgiOS: "Edge",
      EdgA: "Edge",
      Edg: "Edge",
      SamsungBrowser: "Samsung Internet",
      CriOS: "Chrome",
      FxiOS: "Firefox",
      Firefox: "Firefox",
      OPR: "Opera",
      OPiOS: "Opera",
      Chrome: "Chrome",
    };
    if (browser[2] === "Safari") parts.push("Safari");
    else {
      const name = names[browser[1]] ?? browser[1];
      parts.push(`${name} ${browser[2]}`);
      if (name === "Chrome" && !ios && Number(browser[2]) < 111)
        outdated = `Chrome ${browser[2]} é antigo: atualize o Chrome (Play Store)`;
      if (name === "Samsung Internet" && Number(browser[2]) < 22)
        outdated = `Samsung Internet ${browser[2]} é antigo: atualize ou use o Chrome`;
    }
  }
  return { label: parts.join(" · ") || UNKNOWN, outdated };
}

// -------------------------------------------------- registro de acessos
export interface AccessEntry {
  ip: string;
  client: string;
  outdated?: string;
  /** nome do aparelho (definido no próprio app), quando já iniciou */
  name?: string;
  firstAt: string;
  lastAt: string;
  /** abriu a página (HTML) */
  pageAt?: string;
  /** o sistema iniciou e falou com o servidor */
  appAt?: string;
  /** parou na tela de PIN */
  pinAt?: string;
  /** erro do navegador ao iniciar (ex: navegador antigo) */
  error?: { at: string; message: string };
}

const MAX_ENTRIES = 60;
const KEEP_MS = 24 * 3600_000;

export class AccessLog {
  private entries = new Map<string, AccessEntry>();

  record(req: IncomingMessage, ip: string) {
    const url = req.url ?? "/";
    const path = url.split("?")[0];
    const now = new Date().toISOString();
    let e = this.entries.get(ip);
    if (!e) {
      const c = describeClient(String(req.headers["user-agent"] ?? ""));
      e = { ip, client: c.label, outdated: c.outdated, firstAt: now, lastAt: now };
      this.entries.set(ip, e);
      this.prune();
    }
    e.lastAt = now;
    const ua = req.headers["user-agent"];
    if (ua) {
      const c = describeClient(String(ua));
      // pedido sem navegador conhecido (ex: um programa) não apaga o que já se sabia
      if (c.label !== UNKNOWN || e.client === UNKNOWN) {
        e.client = c.label;
        e.outdated = c.outdated;
      }
    }
    const name = req.headers["x-device-name"];
    if (typeof name === "string" && name) {
      try {
        e.name = decodeURIComponent(name).slice(0, 60);
      } catch {
        /* nome inválido */
      }
    }
    if (!path.startsWith("/api/") && !/\.[a-z0-9]+$/i.test(path)) e.pageAt = now;
    else if (path === "/api/bootstrap") e.appAt = now;
  }

  /** O celular está na tela de PIN (bootstrap respondeu "não autorizado"). */
  markPin(ip: string) {
    const e = this.entries.get(ip);
    if (e) e.pinAt = new Date().toISOString();
  }

  clientError(ip: string, message: string, ua: string) {
    const now = new Date().toISOString();
    let e = this.entries.get(ip);
    if (!e) {
      const c = describeClient(ua);
      e = { ip, client: c.label, outdated: c.outdated, firstAt: now, lastAt: now };
      this.entries.set(ip, e);
    }
    e.lastAt = now;
    e.error = { at: now, message: message.slice(0, 300) };
  }

  get(ip: string) {
    return this.entries.get(ip);
  }

  list(): AccessEntry[] {
    this.prune();
    return [...this.entries.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }

  private prune() {
    const limit = new Date(Date.now() - KEEP_MS).toISOString();
    for (const [ip, e] of this.entries) if (e.lastAt < limit) this.entries.delete(ip);
    while (this.entries.size > MAX_ENTRIES) {
      const oldest = [...this.entries.values()].sort((a, b) => a.lastAt.localeCompare(b.lastAt))[0];
      this.entries.delete(oldest.ip);
    }
  }
}

// ------------------------------------------------------------ comandos
function run(file: string, args: string[], timeout = 8000): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout, windowsHide: true, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout ?? ""}${stderr ?? ""}` }),
    );
  });
}

/** Resposta de ping de verdade (o Windows devolve "sucesso" até para "host inacessível"). */
export const pingReplied = (out: string) => /ttl[=:]\s*\d+/i.test(out);

const MAC = /([0-9a-f]{1,2}[:-]){5}[0-9a-f]{1,2}/i;
/** MAC do aparelho na tabela ARP/vizinhos, se o computador o encontrou na rede. */
export function macFromArp(out: string, ip: string): string | undefined {
  const own = new RegExp(`(^|[^\\d.])${ip.replace(/\./g, "\\.")}($|[^\\d.])`);
  for (const line of out.split(/\r?\n/)) {
    if (!own.test(line)) continue;
    // "192.168.0.5 ... incomplete" / "FAILED" não contam
    if (/incomplete|failed/i.test(line)) continue;
    const m = line.match(MAC);
    if (m && !/^(ff[:-]){5}ff$/i.test(m[0]) && !/^(0{1,2}[:-]){5}0{1,2}$/.test(m[0])) return m[0];
  }
  return undefined;
}

async function ping(ip: string): Promise<boolean> {
  const args =
    process.platform === "win32"
      ? ["-n", "2", "-w", "1000", ip]
      : process.platform === "darwin"
        ? ["-c", "2", "-W", "1000", ip]
        : ["-c", "2", "-W", "1", ip];
  const r = await run("ping", args, 6000);
  return pingReplied(r.out);
}

async function arp(ip: string): Promise<string | undefined> {
  if (process.platform === "win32") return macFromArp((await run("arp", ["-a", ip])).out, ip);
  if (process.platform === "linux") {
    const r = await run("ip", ["neigh", "show", ip]);
    if (r.ok) return macFromArp(r.out, ip);
  }
  return macFromArp((await run("arp", ["-n", ip])).out, ip);
}

// --------------------------------------------------- Windows (PowerShell)
function encodePs(script: string) {
  return Buffer.from(script, "utf16le").toString("base64");
}

async function powershell(script: string, timeout = 25_000) {
  const r = await run(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-EncodedCommand",
      encodePs(script),
    ],
    timeout,
  );
  return r;
}

const psString = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Coleta placas, perfis de rede e regras do firewall que valem para o Node. */
function probeScript(node: string) {
  return `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$node = ${psString(node)}
$out = [ordered]@{}
$out.adapters = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object {
  [ordered]@{ name = $_.Name; description = $_.InterfaceDescription } })
$out.profiles = @(Get-NetConnectionProfile | ForEach-Object {
  [ordered]@{ alias = $_.InterfaceAlias; network = $_.Name; category = "$($_.NetworkCategory)" } })
$out.firewall = @(Get-NetFirewallProfile | ForEach-Object {
  [ordered]@{ name = "$($_.Name)"; enabled = ("$($_.Enabled)" -eq 'True'); inbound = "$($_.DefaultInboundAction)" } })
$rules = @()
foreach ($f in (Get-NetFirewallApplicationFilter | Where-Object { $_.Program -like '*node*' })) {
  $p = [Environment]::ExpandEnvironmentVariables("$($f.Program)")
  if ($p -ieq $node) {
    foreach ($r in ($f | Get-NetFirewallRule)) {
      if ("$($r.Direction)" -eq 'Inbound' -and "$($r.Enabled)" -eq 'True') {
        $rules += [ordered]@{ name = $r.DisplayName; action = "$($r.Action)"; profile = "$($r.Profile)" }
      }
    }
  }
}
$out.nodeRules = $rules
$out.ourRule = [bool](Get-NetFirewallRule -DisplayName 'Quick Order' | Where-Object { "$($_.Enabled)" -eq 'True' })
$out | ConvertTo-Json -Depth 5 -Compress
`;
}

/** Libera o sistema no firewall: remove bloqueios do Node e cria a regra "Quick Order". */
function fixScript(node: string, ports: number[]) {
  return `
$ErrorActionPreference = 'Stop'
$node = ${psString(node)}
Get-NetFirewallRule -DisplayName 'Quick Order' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Get-NetFirewallRule -DisplayName 'Quick Order (endereço fixo)' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
foreach ($f in (Get-NetFirewallApplicationFilter | Where-Object { $_.Program -like '*node*' })) {
  $p = [Environment]::ExpandEnvironmentVariables("$($f.Program)")
  if ($p -ieq $node) {
    $f | Get-NetFirewallRule | Where-Object { "$($_.Direction)" -eq 'Inbound' -and "$($_.Action)" -eq 'Block' } | Remove-NetFirewallRule
  }
}
New-NetFirewallRule -DisplayName 'Quick Order' -Description 'Celulares acessam o sistema de comandas' -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${ports.join(",")} -Program $node -Profile Any | Out-Null
New-NetFirewallRule -DisplayName 'Quick Order (endereço fixo)' -Description 'Nome fixo do sistema na rede (.local)' -Direction Inbound -Action Allow -Protocol UDP -LocalPort 5353 -Program $node -Profile Any | Out-Null
exit 0
`;
}

interface WinProbe {
  adapters?: { name: string; description: string }[] | { name: string; description: string };
  profiles?: { alias: string; network: string; category: string }[] | object;
  firewall?: { name: string; enabled: boolean; inbound: string }[] | object;
  nodeRules?: { name: string; action: string; profile: string }[] | object;
  ourRule?: boolean;
}

const arr = <T>(x: T[] | T | undefined | null): T[] => (Array.isArray(x) ? x : x ? [x] : []);

export type FirewallStatus = "ok" | "blocked" | "unknown" | "not-windows";

export interface FirewallInfo {
  status: FirewallStatus;
  /** perfil da rede atual: "Public", "Private", "DomainAuthenticated" */
  category?: string;
  detail?: string;
}

/** Interpreta o que o PowerShell devolveu (testável fora do Windows). */
export function firewallVerdict(probe: WinProbe, alias: string | undefined): FirewallInfo {
  const profiles = arr(probe.profiles as { alias: string; network: string; category: string }[]);
  const fw = arr(probe.firewall as { name: string; enabled: boolean; inbound: string }[]);
  const rules = arr(probe.nodeRules as { name: string; action: string; profile: string }[]);
  const prof = profiles.find((p) => p.alias === alias) ?? profiles[0];
  const category = prof?.category;
  if (!fw.length) return { status: "unknown", category };
  const fwName =
    category === "DomainAuthenticated" ? "Domain" : category === "Private" ? "Private" : "Public";
  const fwProfile = fw.find((f) => f.name === fwName);
  if (fwProfile && !fwProfile.enabled)
    return { status: "ok", category, detail: "firewall desligado" };
  const covers = (profile: string) => /any/i.test(profile) || profile.includes(fwName);
  const block = rules.find((r) => /block/i.test(r.action) && covers(r.profile));
  if (block)
    return {
      status: "blocked",
      category,
      detail: `regra "${block.name}" bloqueia o Node em redes ${fwName === "Public" ? "públicas" : fwName === "Private" ? "privadas" : "de domínio"}`,
    };
  const allow = probe.ourRule || rules.some((r) => /allow/i.test(r.action) && covers(r.profile));
  if (allow) return { status: "ok", category };
  if (fwProfile && /allow/i.test(fwProfile.inbound)) return { status: "ok", category };
  return { status: "blocked", category, detail: "nenhuma regra libera o Node nesta rede" };
}

// ------------------------------------------------------------ relatório
export interface NetworkReport {
  addresses: LanAddress[];
  /** nome do Wi-Fi/rede do computador (Windows) */
  networkName?: string;
  firewall: FirewallInfo;
  warnings: { level: "error" | "warn" | "info"; code: string; text: string }[];
  checkedAt: string;
}

export class Diagnostics {
  readonly access = new AccessLog();
  private winProbe?: { at: number; data: WinProbe | null };
  private probing?: Promise<WinProbe | null>;

  constructor(
    private ports: () => number[],
    private ipChange: () => { from: string; to: string; at: string } | undefined,
  ) {}

  private async probe(force = false): Promise<WinProbe | null> {
    if (process.platform !== "win32") return null;
    if (!force && this.winProbe && Date.now() - this.winProbe.at < 60_000)
      return this.winProbe.data;
    this.probing ??= (async () => {
      const r = await powershell(probeScript(process.execPath));
      let data: WinProbe | null = null;
      try {
        const json = r.out.slice(r.out.indexOf("{"), r.out.lastIndexOf("}") + 1);
        data = JSON.parse(json) as WinProbe;
      } catch {
        data = null;
      }
      this.winProbe = { at: Date.now(), data };
      return data;
    })().finally(() => (this.probing = undefined));
    return this.probing;
  }

  async report(force = false): Promise<NetworkReport> {
    const probe = await this.probe(force);
    const descriptions: Record<string, string> = {};
    for (const a of arr(probe?.adapters)) descriptions[a.name] = a.description;
    const addresses = lanAddresses(os.networkInterfaces(), descriptions);
    const primary = addresses[0];
    const profiles = arr(probe?.profiles as { alias: string; network: string; category: string }[]);
    const networkName = profiles.find((p) => p.alias === primary?.name)?.network;
    const firewall: FirewallInfo =
      process.platform !== "win32"
        ? { status: "not-windows" }
        : probe
          ? firewallVerdict(probe, primary?.name)
          : { status: "unknown" };

    const warnings: NetworkReport["warnings"] = [];
    if (!primary) {
      warnings.push({
        level: "error",
        code: "no-network",
        text: "Este computador não está conectado a nenhuma rede. Ligue-o ao Wi-Fi ou ao cabo do roteador.",
      });
    } else if (primary.kind === "tethering") {
      warnings.push({
        level: "error",
        code: "tethering",
        text: "Este computador está recebendo internet de um celular pelo cabo USB (ancoragem). Nessa ligação, os outros celulares não conseguem chegar nele. Ligue o computador no Wi-Fi ou no cabo do roteador.",
      });
    }
    if (firewall.status === "blocked") {
      warnings.push({
        level: "error",
        code: "firewall",
        text: `O Firewall do Windows está bloqueando os celulares (${firewall.detail}). Clique em "Liberar no firewall".`,
      });
    }
    const real = addresses.filter((a) => a.kind !== "vpn");
    if (real.length > 1) {
      warnings.push({
        level: "info",
        code: "multi",
        text: `O computador está em mais de uma rede (${real.map((a) => `${a.name}: ${subnetLabel(a)}`).join(", ")}). Os celulares precisam estar na rede do endereço do QR code.`,
      });
    }
    const change = this.ipChange();
    if (change && Date.now() - Date.parse(change.at) < 3 * 86400_000) {
      warnings.push({
        level: "warn",
        code: "ip-changed",
        text: `O endereço deste computador mudou (era ${change.from}, agora é ${change.to}). Celulares que salvaram o endereço antigo precisam escanear o QR code de novo. Para não mudar mais, use o endereço fixo (.local) ou peça para reservar o IP no roteador.`,
      });
    }
    return { addresses, networkName, firewall, warnings, checkedAt: new Date().toISOString() };
  }

  /** Testa um celular pelo IP que aparece nos ajustes de Wi-Fi dele. */
  async checkPhone(ipRaw: string): Promise<PhoneCheck> {
    const ip = ipRaw.trim();
    if (!isIPv4(ip)) return { verdict: "invalid", ip };
    const addresses = lanAddresses(os.networkInterfaces());
    if (addresses.some((a) => a.address === ip)) return { verdict: "self", ip };
    const net = addresses.find((a) => a.kind !== "vpn" && sameSubnet(ip, a));
    const seen = this.access.get(ip);
    const firewallBlocked = (await this.report()).firewall.status === "blocked";
    const base = { ip, seen, firewallBlocked, pcAddress: addresses[0]?.address };
    if (!net) {
      return {
        ...base,
        verdict: "other-network",
        pcNetwork: addresses[0] ? subnetLabel(addresses[0]) : undefined,
      };
    }
    if (seen && Date.now() - Date.parse(seen.lastAt) < 30 * 60_000) {
      return { ...base, verdict: "reached", pcNetwork: subnetLabel(net) };
    }
    const replied = await ping(ip);
    const mac = await arp(ip);
    return {
      ...base,
      pcNetwork: subnetLabel(net),
      verdict: replied ? "reachable" : mac ? "silent" : "unreachable",
    };
  }

  /** Abre o pedido de administrador do Windows e libera o sistema no firewall. */
  async fixFirewall(): Promise<{ ok: boolean; message: string }> {
    if (process.platform !== "win32") return { ok: false, message: "Só existe no Windows." };
    const inner = encodePs(fixScript(process.execPath, this.ports()));
    const outer = `
$ErrorActionPreference = 'Stop'
try {
  $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${inner}'
  exit $p.ExitCode
} catch { exit 5 }
`;
    const r = await powershell(outer, 120_000);
    const after = await this.report(true);
    if (after.firewall.status === "ok") return { ok: true, message: "Firewall liberado." };
    return {
      ok: false,
      message: r.ok
        ? "Não foi possível confirmar a liberação. Tente de novo ou libere o Node.js manualmente no firewall."
        : 'O Windows não deu permissão. Clique de novo e responda "Sim" na janela que pede permissão de administrador.',
    };
  }
}

export type PhoneVerdict =
  "invalid" | "self" | "other-network" | "reached" | "reachable" | "silent" | "unreachable";

export interface PhoneCheck {
  verdict: PhoneVerdict;
  ip: string;
  pcAddress?: string;
  pcNetwork?: string;
  seen?: AccessEntry;
  firewallBlocked?: boolean;
}

export { classifyAdapter };
