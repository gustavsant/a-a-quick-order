/**
 * Gera um pacote pronto para instalar em outro computador:
 *   release/QuickOrder-v<versão>.zip
 * com o sistema já compilado (dist/), os scripts de início e o README.
 * No computador do restaurante basta ter o Node.js — não precisa de npm install nem de internet.
 *
 * Uso: npm run package
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const PREFIX = "QuickOrder/";

for (const f of ["dist/server.mjs", "dist/client/index.html"]) {
  if (!fs.existsSync(path.join(root, f))) {
    console.error(`Falta ${f}. Rode "npm run build" antes.`);
    process.exit(1);
  }
}

/** [caminho no zip, caminho no disco] */
const entries = [];
function addDir(rel) {
  for (const name of fs.readdirSync(path.join(root, rel)).sort()) {
    const r = path.posix.join(rel, name);
    if (fs.statSync(path.join(root, r)).isDirectory()) addDir(r);
    else entries.push([r, path.join(root, r)]);
  }
}
addDir("dist");
for (const f of ["iniciar.bat", "iniciar.sh", "README.md"]) entries.push([f, path.join(root, f)]);

// ------------------------------------------------------------ zip mínimo
function dosDateTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

const chunks = [];
const central = [];
let offset = 0;
const { time, date } = dosDateTime(new Date());
const dirs = new Set();

function writeEntry(name, data, mode) {
  const isDir = name.endsWith("/");
  const nameBuf = Buffer.from(name, "utf8");
  const deflated = isDir ? data : zlib.deflateRawSync(data, { level: 9 });
  const method = isDir || deflated.length >= data.length ? 0 : 8;
  const body = method === 8 ? deflated : data;
  const crc = isDir ? 0 : zlib.crc32(data);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6); // nomes em UTF-8
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  chunks.push(local, nameBuf, body);

  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE((3 << 8) | 20, 4); // feito em "unix": guarda as permissões
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(0x0800, 8);
  cd.writeUInt16LE(method, 10);
  cd.writeUInt16LE(time, 12);
  cd.writeUInt16LE(date, 14);
  cd.writeUInt32LE(crc, 16);
  cd.writeUInt32LE(body.length, 20);
  cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE(((mode << 16) | (isDir ? 0x10 : 0)) >>> 0, 38);
  cd.writeUInt32LE(offset, 42);
  central.push(cd, nameBuf);

  offset += local.length + nameBuf.length + body.length;
}

function ensureDirs(name) {
  const parts = name.split("/").slice(0, -1);
  for (let i = 1; i <= parts.length; i++) {
    const d = parts.slice(0, i).join("/") + "/";
    if (!dirs.has(d)) {
      dirs.add(d);
      writeEntry(d, Buffer.alloc(0), 0o40755);
    }
  }
}

for (const [rel, file] of entries) {
  const name = PREFIX + rel;
  ensureDirs(name);
  const data = fs.readFileSync(file);
  writeEntry(name, data, rel.endsWith(".sh") ? 0o100755 : 0o100644);
}

const cdBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(dirs.size + entries.length, 8);
end.writeUInt16LE(dirs.size + entries.length, 10);
end.writeUInt32LE(cdBuf.length, 12);
end.writeUInt32LE(offset, 16);

const outDir = path.join(root, "release");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `QuickOrder-v${pkg.version}.zip`);
fs.writeFileSync(out, Buffer.concat([...chunks, cdBuf, end]));
console.log(
  `\n  Pacote gerado: ${path.relative(root, out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`,
);
console.log(
  "  Copie para o computador do restaurante, extraia e dê dois cliques em iniciar.bat.\n",
);
