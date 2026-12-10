import type { QueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { AdminStatus } from "./types";

/** Bloqueia de novo neste aparelho e apaga os números que já tinham sido carregados. */
export async function lockAdmin(qc: QueryClient) {
  const cur = qc.getQueryData<AdminStatus>(["admin"]);
  if (!cur?.enabled || !cur.unlocked) return;
  qc.setQueryData<AdminStatus>(["admin"], { enabled: true, unlocked: false });
  try {
    await api("/api/admin/logout", { method: "POST" });
  } catch {
    /* sem conexão: no servidor o acesso vence sozinho */
  }
  qc.removeQueries({ queryKey: ["stats"] });
}
