// Empacota o servidor (server/*.ts + código compartilhado de src/lib) num
// único arquivo dist/server.mjs, sem dependências — basta ter o Node instalado.
import { build } from "esbuild";

await build({
  entryPoints: ["server/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: "dist/server.mjs",
  legalComments: "none",
  banner: {
    js: "import { createRequire as __qoRequire } from 'node:module'; const require = __qoRequire(import.meta.url);",
  },
  logLevel: "info",
});
