/**
 * Servidor local do Quick Order. Roda no computador do restaurante e:
 *  - serve o site para o próprio PC e para os celulares da mesma rede Wi-Fi
 *  - guarda os dados num banco SQLite local (pasta data/)
 *  - avisa todos os dispositivos em tempo real quando algo muda
 *  - imprime direto na impressora térmica, sem janela de impressão
 *
 * Uso: node dist/server.mjs [--port 3000] [--data ./data] [--open]
 *  (ou variáveis de ambiente PORT e DATA_DIR)
 */
import { exec } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderUnicodeCompact } from "uqr";
import { createApiHandler, createContext, lanUrls, VERSION } from "./api";
import { startAutoBackup } from "./backup";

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
  res.writeHead(200, {
    "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
    "Content-Length": stat.size,
    "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
  });
  if (req.method === "HEAD") res.end();
  else fs.createReadStream(file).pipe(res);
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

const server = http.createServer(async (req, res) => {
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
});

server.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n  A porta ${port} já está em uso — o sistema provavelmente já está aberto.`);
    console.error(`  Para rodar outra instância, use outra porta: --port ${port + 1}\n`);
    if (shouldOpen) openBrowser(`http://localhost:${port}`);
  } else console.error(e);
  process.exit(1);
});

server.listen(port, host, () => {
  const settings = ctx.store.getSettings();
  const urls = lanUrls(port);
  console.log(`\n  ${settings.storeName} — Quick Order v${VERSION}`);
  console.log(`  ─────────────────────────────────────────────`);
  console.log(`  Neste computador:   http://localhost:${port}`);
  for (const u of urls) console.log(`  Nos celulares:      ${u}`);
  console.log(`  Dados em:           ${dataDir}`);
  if (urls[0]) {
    console.log(`\n  Aponte a câmera do celular (no mesmo Wi-Fi):\n`);
    const qr = renderUnicodeCompact(urls[0], { border: 1 });
    console.log(qr.replace(/^/gm, "  "));
  }
  console.log(`\n  Deixe esta janela aberta enquanto o restaurante estiver funcionando.\n`);
  if (shouldOpen) openBrowser(`http://localhost:${port}`);
});

function shutdown() {
  stopBackup();
  server.close();
  ctx.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
