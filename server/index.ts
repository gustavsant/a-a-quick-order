/**
 * Servidor local do Quick Order. Roda no computador do restaurante e:
 *  - serve o site para o próprio PC e para os celulares da mesma rede Wi-Fi
 *  - guarda os dados num banco SQLite local (pasta data/)
 *  - avisa todos os dispositivos em tempo real quando algo muda
 *  - imprime direto na impressora térmica, sem janela de impressão
 *
 * Uso: node dist/server.mjs [--port 3000] [--data ./data] [--open]
 *        [--porta-curta false] [--nome-fixo false]
 *  (ou variáveis de ambiente PORT e DATA_DIR)
 *
 * Esqueceu a senha do administrador: node dist/server.mjs --remover-senha-admin
 *
 * Para os celulares acharem o computador com facilidade, ele também atende:
 *  - na porta 80, se estiver livre: http://192.168.0.15 (sem ":3000")
 *  - pelo nome fixo http://<nome-do-restaurante>.local (mDNS), que não muda
 *    quando o roteador troca o IP do computador
 */
import { exec } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import zlib from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderUnicodeCompact } from "uqr";
import { createApiHandler, createContext, lanUrls, VERSION } from "./api";
import { removeAdminPassword } from "./auth";
import { startAutoBackup } from "./backup";
import { MdnsResponder, mdnsName } from "./mdns";

// node:sqlite (o banco) só vem pronto a partir do Node 22.13
{
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13)) {
    console.error(
      `\n  Este sistema precisa do Node.js 22.13 ou mais novo (instalado: ${process.version}).`,
    );
    console.error("  Baixe a versão LTS em https://nodejs.org , instale e abra de novo.\n");
    process.exit(1);
  }
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : "true";
}

const port = Number(arg("port") ?? process.env.PORT ?? 3000);
const host = arg("host") ?? process.env.HOST ?? "0.0.0.0";
const dataDir = path.resolve(arg("data") ?? process.env.DATA_DIR ?? "data");
const shouldOpen = arg("open") === "true" || process.env.OPEN_BROWSER === "1";
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.join(here, "client");

// esqueceu a senha do administrador: apaga a senha e sai (o sistema pode estar aberto)
if (process.argv.includes("--remover-senha-admin")) {
  const r = removeAdminPassword(dataDir);
  if (r === "no-data") {
    console.error(`\n  Não achei os dados do sistema em ${dataDir}`);
    console.error("  Rode o comando dentro da pasta do sistema (a que tem o iniciar.bat).\n");
    process.exit(1);
  }
  console.log(
    r === "removed"
      ? "\n  Senha do administrador removida. O Dashboard abre sem senha;" +
          "\n  crie uma nova em Configurações → Aparelhos → Senha do administrador.\n"
      : "\n  Não havia senha do administrador definida.\n",
  );
  process.exit(0);
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  let rel = decodeURIComponent(url.pathname);
  let file = path.normalize(path.join(clientDir, rel));
  if (!file.startsWith(clientDir)) {
    res.writeHead(403).end();
    return;
  }
  let stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat || stat.isDirectory()) {
    // rota do app (SPA): devolve o index.html
    if (path.extname(rel)) {
      res.writeHead(404).end();
      return;
    }
    rel = "/index.html";
    file = path.join(clientDir, rel);
    stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Site não compilado. Rode: npm run build");
      return;
    }
  }
  const immutable = rel.startsWith("/assets/");
  const ext = path.extname(file).toLowerCase();
  const headers: http.OutgoingHttpHeaders = {
    "Content-Type": MIME[ext] ?? "application/octet-stream",
    "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    Vary: "Accept-Encoding",
  };
  // compactado: o site abre bem mais rápido no Wi-Fi fraco dos celulares
  const gz = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
  if (gz && stat.size > 1024) {
    const body = gzipped(file, stat);
    res.writeHead(200, { ...headers, "Content-Encoding": "gzip", "Content-Length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
    return;
  }
  res.writeHead(200, { ...headers, "Content-Length": stat.size });
  if (req.method === "HEAD") res.end();
  else fs.createReadStream(file).pipe(res);
}

const COMPRESSIBLE = new Set([".html", ".js", ".css", ".json", ".svg", ".txt", ".ico"]);
const gzCache = new Map<string, { mtime: number; body: Buffer }>();
function gzipped(file: string, stat: fs.Stats): Buffer {
  const hit = gzCache.get(file);
  if (hit && hit.mtime === stat.mtimeMs) return hit.body;
  const body = zlib.gzipSync(fs.readFileSync(file), { level: 6 });
  gzCache.set(file, { mtime: stat.mtimeMs, body });
  return body;
}

function openBrowser(url: string) {
  const cmd =
    process.platform === "win32"
      ? `start "" "${url}"`
      : process.platform === "darwin"
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

const ctx = createContext(dataDir, () => port);
const api = createApiHandler(ctx);
const stopBackup = startAutoBackup(ctx.store);

async function onRequest(req: http.IncomingMessage, res: http.ServerResponse) {
  try {
    if (await api(req, res)) return;
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }
    serveStatic(req, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
}

/** Celular que saiu do Wi-Fi sem avisar: o sistema percebe em segundos, não em minutos. */
function tuneSockets(s: http.Server) {
  s.on("connection", (socket) => socket.setKeepAlive(true, 10_000));
  s.keepAliveTimeout = 65_000;
  s.headersTimeout = 70_000;
}

const server = http.createServer(onRequest);
tuneSockets(server);

/** Também atende na porta 80 (endereço sem ":3000"), se ela estiver livre. */
function listenShortPort(): Promise<boolean> {
  if (port === 80 || arg("porta-curta") === "false" || process.env.SHORT_PORT === "0")
    return Promise.resolve(false);
  return new Promise((resolve) => {
    const alt = http.createServer(onRequest);
    tuneSockets(alt);
    alt.once("error", () => resolve(false));
    alt.listen(80, host, () => resolve(true));
  });
}

server.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n  A porta ${port} já está em uso — o sistema provavelmente já está aberto.`);
    console.error(`  Para rodar outra instância, use outra porta: --port ${port + 1}\n`);
    if (shouldOpen) openBrowser(`http://localhost:${port}`);
  } else console.error(e);
  process.exit(1);
});

server.listen(port, host, async () => {
  ctx.net.shortPort = await listenShortPort();
  if (arg("nome-fixo") !== "false" && process.env.MDNS !== "0") {
    const mdns = new MdnsResponder(() => mdnsName(ctx.store.getSettings().storeName));
    if (await mdns.start()) ctx.net.mdns = mdns;
  }
  const settings = ctx.store.getSettings();
  const urls = lanUrls(port, ctx.net.shortPort);
  console.log(`\n  ${settings.storeName} — Quick Order v${VERSION}`);
  console.log(`  ─────────────────────────────────────────────`);
  console.log(`  Neste computador:   http://localhost:${port}`);
  for (const u of urls) console.log(`  Nos celulares:      ${u}`);
  if (ctx.net.mdns)
    console.log(
      `  Endereço fixo:      http://${ctx.net.mdns.fqdn()}${ctx.net.shortPort ? "" : `:${port}`}  (iPhone)`,
    );
  console.log(`  Dados em:           ${dataDir}`);
  if (urls[0]) {
    console.log(`\n  Aponte a câmera do celular (no mesmo Wi-Fi):\n`);
    const qr = renderUnicodeCompact(urls[0], { border: 1 });
    console.log(qr.replace(/^/gm, "  "));
  }
  console.log(`\n  Deixe esta janela aberta enquanto o restaurante estiver funcionando.\n`);
  if (shouldOpen) openBrowser(`http://localhost:${port}`);

  // problemas que impedem os celulares de entrar (firewall, ancoragem USB...)
  void ctx.diag.report().then((r) => {
    for (const w of r.warnings.filter((x) => x.level === "error"))
      console.log(
        `  ⚠ ATENÇÃO: ${w.text}\n    (Configurações → Aparelhos → Diagnóstico de conexão)\n`,
      );
  });
});

function shutdown() {
  stopBackup();
  server.close();
  ctx.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
