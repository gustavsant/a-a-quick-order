import { useRef, useState } from "react";
import { Download, FolderOpen, Upload } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { useServerInfo } from "@/lib/queries";

export function BackupPanel({ compact = false }: { compact?: boolean }) {
  const { data: info } = useServerInfo();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const modeRef = useRef<"all" | "settings">("all");
  const [busy, setBusy] = useState(false);

  function pick(mode: "all" | "settings") {
    modeRef.current = mode;
    fileRef.current?.click();
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const mode = modeRef.current;
    const msg =
      mode === "all"
        ? "Isto vai SUBSTITUIR todas as comandas e configurações desta loja pelas do backup. Continuar?"
        : "Importar configurações, produtos, logo e impressora do backup? As comandas atuais são mantidas.";
    if (!confirm(msg)) return;
    setBusy(true);
    try {
      const data = JSON.parse(await file.text());
      const r = await api<{ orders: number }>(`/api/backup?mode=${mode}`, {
        method: "POST",
        body: data,
      });
      await qc.invalidateQueries();
      toast.success(
        mode === "all" ? `Backup restaurado (${r.orders} comandas)` : "Configurações importadas",
      );
    } catch (e) {
      toast.error(e instanceof SyntaxError ? "Arquivo inválido" : errorMessage(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      {!compact && (
        <>
          <div>
            <div className="font-medium text-sm mb-1">Exportar</div>
            <p className="text-xs text-muted-foreground mb-2">
              Baixa um arquivo com tudo: configurações, produtos, logo e todas as comandas. Guarde
              num pendrive ou na nuvem, ou use para montar a loja em outro computador.
            </p>
            <Button asChild variant="outline">
              <a href="/api/backup" download>
                <Download className="h-4 w-4 mr-1" /> Baixar backup completo
              </a>
            </Button>
          </div>
          <div className="border-t" />
        </>
      )}
      <div>
        <div className="font-medium text-sm mb-1">Importar</div>
        <p className="text-xs text-muted-foreground mb-2">
          Use "só configurações" para criar outra loja com os mesmos produtos e visual, mas
          começando sem comandas.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => pick("settings")} disabled={busy}>
            <Upload className="h-4 w-4 mr-1" /> Só configurações e produtos
          </Button>
          {!compact && (
            <Button
              variant="outline"
              onClick={() => pick("all")}
              disabled={busy}
              className="text-destructive border-destructive/40"
            >
              <Upload className="h-4 w-4 mr-1" /> Restaurar tudo
            </Button>
          )}
        </div>
      </div>
      {!compact && info && (
        <div className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground flex gap-2">
          <FolderOpen className="h-4 w-4 shrink-0" />
          <div>
            Os dados ficam no computador-servidor ({info.hostname}) em{" "}
            <code className="break-all">{info.dataDir}</code>. Uma cópia automática do banco é salva
            por dia na subpasta <code>backups</code> (últimos 30 dias).
          </div>
        </div>
      )}
    </div>
  );
}
