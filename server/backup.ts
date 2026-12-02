import fs from "node:fs";
import path from "node:path";
import { localDateKey } from "../src/lib/format";
import type { Store } from "./db";

const KEEP = 30;

/** Uma cópia do banco por dia em data/backups (mantém os últimos 30 dias). */
export function startAutoBackup(store: Store): () => void {
  const dir = path.join(store.dataDir, "backups");
  const run = () => {
    try {
      store.snapshotTo(path.join(dir, `quick-order-${localDateKey()}.db`));
      const files = fs
        .readdirSync(dir)
        .filter((f) => /^quick-order-\d{4}-\d{2}-\d{2}\.db$/.test(f))
        .sort();
      for (const f of files.slice(0, Math.max(0, files.length - KEEP))) {
        fs.rmSync(path.join(dir, f), { force: true });
      }
    } catch (e) {
      console.error("[backup] falhou:", e instanceof Error ? e.message : e);
    }
  };
  run();
  const timer = setInterval(run, 60 * 60 * 1000); // a cada hora atualiza o arquivo do dia
  timer.unref?.();
  return () => clearInterval(timer);
}
