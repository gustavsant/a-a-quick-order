/**
 * Formas de entregar os bytes ESC/POS para a impressora:
 *  - network: impressora com cabo de rede/Wi-Fi, porta RAW 9100
 *  - system:  impressora instalada no computador-servidor (USB). No Windows
 *             usa o spooler em modo RAW; no Linux/macOS usa o CUPS (lp -o raw)
 *  - device:  escreve direto num dispositivo (ex: /dev/usb/lp0, \\.\COM3)
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { PrinterSettings } from "../../src/lib/types";
import { uid } from "../../src/lib/format";

const isWindows = process.platform === "win32";

function run(
  cmd: string,
  args: string[],
  opts: { input?: Buffer; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {},
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      env: { ...process.env, ...opts.env },
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("A impressora demorou demais para responder"));
    }, opts.timeoutMs ?? 30_000);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code });
    });
    if (opts.input) child.stdin.end(opts.input);
    else child.stdin.end();
  });
}

// --------------------------------------------------------------- Windows
const PS_RAW_PRINT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class QORawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string name, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern int StartDocPrinter(IntPtr h, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr h, byte[] buf, int count, out int written);
  public static void Send(string printer, byte[] data, string doc) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero))
      throw new Win32Exception(Marshal.GetLastWin32Error(), "Impressora '" + printer + "' nao encontrada");
    try {
      DOCINFO di = new DOCINFO();
      di.pDocName = doc;
      di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) throw new Win32Exception(Marshal.GetLastWin32Error());
      try {
        StartPagePrinter(h);
        int written;
        if (!WritePrinter(h, data, data.Length, out written) || written != data.Length)
          throw new Win32Exception(Marshal.GetLastWin32Error());
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
'@
[QORawPrinter]::Send($env:QO_PRINTER, [System.IO.File]::ReadAllBytes($env:QO_FILE), 'Comanda')
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
`;

const PS_LIST_PRINTERS = String.raw`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try { Get-CimInstance -ClassName Win32_Printer | ForEach-Object { $_.Name } }
catch { Get-WmiObject -Class Win32_Printer | ForEach-Object { $_.Name } }
`;

function powershell(script: string, env?: NodeJS.ProcessEnv) {
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return run(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
    { env },
  );
}

async function printWindows(name: string, data: Buffer) {
  const file = path.join(os.tmpdir(), `quick-order-${uid()}.bin`);
  await fs.promises.writeFile(file, data);
  try {
    const r = await powershell(PS_RAW_PRINT, { QO_PRINTER: name, QO_FILE: file });
    if (r.code !== 0) throw new Error(r.stderr.trim() || "Falha ao enviar para a impressora");
  } finally {
    fs.promises.rm(file, { force: true }).catch(() => {});
  }
}

// -------------------------------------------------------- Linux / macOS
async function printCups(name: string, data: Buffer) {
  const r = await run("lp", ["-d", name, "-o", "raw"], { input: data }).catch((e) => {
    if ((e as NodeJS.ErrnoException).code === "ENOENT")
      throw new Error("Comando 'lp' não encontrado (instale o CUPS)");
    throw e;
  });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "Falha ao enviar para a impressora");
}

// --------------------------------------------------------------- rede
function printNetwork(host: string, port: number, data: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      if (err) reject(err);
      else resolve();
    };
    const sock = net.createConnection({ host, port });
    sock.setTimeout(6000);
    sock.once("connect", () => {
      sock.end(data, () => {
        finish();
        setTimeout(() => sock.destroy(), 1000);
      });
    });
    sock.once("timeout", () => {
      sock.destroy();
      finish(new Error(`Impressora ${host}:${port} não respondeu (está ligada e na mesma rede?)`));
    });
    sock.once("error", (e: NodeJS.ErrnoException) => {
      const msg =
        e.code === "ECONNREFUSED"
          ? `A impressora ${host} recusou a conexão na porta ${port}`
          : e.code === "EHOSTUNREACH" || e.code === "ENETUNREACH" || e.code === "ETIMEDOUT"
            ? `Impressora ${host} não encontrada na rede`
            : e.code === "ENOTFOUND"
              ? `Endereço "${host}" inválido`
              : e.message;
      finish(new Error(msg));
    });
  });
}

// ------------------------------------------------------------ dispositivo
async function printDevice(devicePath: string, data: Buffer) {
  try {
    await fs.promises.writeFile(devicePath, data);
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "EACCES" || err.code === "EPERM")
      throw new Error(`Sem permissão para escrever em ${devicePath}`);
    if (err.code === "ENOENT") throw new Error(`Dispositivo ${devicePath} não encontrado`);
    throw err;
  }
}

export function isPrinterConfigured(p: PrinterSettings): boolean {
  if (p.type === "network") return !!p.host.trim();
  if (p.type === "system") return !!p.name.trim();
  if (p.type === "device") return !!p.path.trim();
  return false;
}

export async function sendToPrinter(p: PrinterSettings, data: Buffer): Promise<void> {
  if (!isPrinterConfigured(p)) throw new Error("Nenhuma impressora configurada");
  if (p.type === "network") return printNetwork(p.host.trim(), p.port || 9100, data);
  if (p.type === "device") return printDevice(p.path.trim(), data);
  if (isWindows) return printWindows(p.name, data);
  return printCups(p.name, data);
}

/** Impressoras instaladas no computador-servidor. */
export async function listSystemPrinters(): Promise<string[]> {
  try {
    if (isWindows) {
      const r = await powershell(PS_LIST_PRINTERS);
      return r.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    let r = await run("lpstat", ["-e"]);
    if (r.code === 0 && r.stdout.trim()) {
      return r.stdout
        .split(/\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    r = await run("lpstat", ["-a"]);
    return r.stdout
      .split(/\n/)
      .map((s) => s.split(/\s+/)[0])
      .filter(Boolean);
  } catch {
    return [];
  }
}
