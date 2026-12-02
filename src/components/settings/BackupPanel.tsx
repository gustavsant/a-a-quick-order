import { useRef, useState } from "react";
import { Bookmark, Copy, Download, FolderOpen, History, Upload } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import {
  convertLegacy,
  isLegacyExport,
  LEGACY_BOOKMARKLET,
  LEGACY_EXPORT_SNIPPET,
  summarizeLegacy,
  type LegacyExport,
} from "@/lib/legacy";
import { useServerInfo } from "@/lib/queries";
import type { Settings } from "@/lib/types";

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

  async function importLegacy(data: LegacyExport) {
    const sum = summarizeLegacy(data);
    if (!sum.orders && !sum.products) {
      toast.error("O arquivo da versão antiga está vazio");
      return;
    }
    const ok = confirm(
      `Arquivo da versão antiga${sum.storeName ? ` (${sum.storeName})` : ""}: ` +
        `${sum.orders} comandas e ${sum.products} produtos.\n\n` +
        "Nome do restaurante, rodapé, logo e produtos serão trocados pelos da versão antiga. " +
        "A cor, a impressora e as comandas já feitas aqui são mantidas. Continuar?",
    );
    if (!ok) return;
    const current = await api<Settings>("/api/settings");
    const backup = await convertLegacy(data, current);
    const r = await api<{ orders: number }>("/api/backup?mode=merge", {
      method: "POST",
      body: backup,
    });
    await qc.invalidateQueries();
    toast.success(`Versão antiga importada: ${r.orders} comandas`);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      toast.error("Arquivo inválido");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (isLegacyExport(data)) {
      setBusy(true);
      try {
        await importLegacy(data);
      } catch (e) {
        toast.error(errorMessage(e));
      } finally {
        setBusy(false);
        if (fileRef.current) fileRef.current.value = "";
      }
      return;
    }
    const mode = modeRef.current;
    const msg =
      mode === "all"
        ? "Isto vai SUBSTITUIR todas as comandas e configurações deste restaurante pelas do backup. Continuar?"
        : "Importar configurações, produtos, logo e impressora do backup? As comandas atuais são mantidas.";
    if (!confirm(msg)) {
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setBusy(true);
    try {
      const r = await api<{ orders: number }>(`/api/backup?mode=${mode}`, {
        method: "POST",
        body: data,
      });
      await qc.invalidateQueries();
      toast.success(
        mode === "all" ? `Backup restaurado (${r.orders} comandas)` : "Configurações importadas",
      );
    } catch (e) {
      toast.error(errorMessage(e));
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
              num pendrive ou na nuvem, ou use para montar o restaurante em outro computador.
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
          Use "só configurações" para criar outro restaurante com os mesmos produtos e visual, mas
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
      {compact ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            Usava a versão antiga (no navegador)? Trazer comandas e produtos
          </summary>
          <div className="mt-3">
            <LegacyImport onPick={() => pick("settings")} busy={busy} />
          </div>
        </details>
      ) : (
        <>
          <div className="border-t" />
          <LegacyImport onPick={() => pick("settings")} busy={busy} />
        </>
      )}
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

function LegacyImport({ onPick, busy }: { onPick: () => void; busy: boolean }) {
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(LEGACY_EXPORT_SNIPPET);
      toast.success("Código copiado");
    } catch {
      toast.info("Selecione o código abaixo e copie (Ctrl+C)");
    }
  }

  return (
    <div>
      <div className="font-medium text-sm mb-1 flex items-center gap-1.5">
        <History className="h-4 w-4" /> Trazer dados da versão antiga
      </div>
      <p className="text-xs text-muted-foreground mb-2">
        A versão anterior guardava as comandas dentro do navegador. Para trazer tudo para cá:
      </p>
      <ol className="text-xs text-muted-foreground list-decimal pl-5 space-y-1.5 mb-3">
        <li>
          Arraste este botão para a barra de favoritos do navegador (Ctrl+Shift+B mostra a barra):{" "}
          <a
            ref={(el) => el?.setAttribute("href", LEGACY_BOOKMARKLET)}
            onClick={(e) => {
              e.preventDefault();
              toast.info("Arraste o botão para a barra de favoritos em vez de clicar");
            }}
            className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 font-medium text-foreground cursor-grab"
          >
            <Bookmark className="h-3 w-3" /> Exportar Quick Order antigo
          </a>
        </li>
        <li>
          Abra o site antigo <b>no mesmo navegador onde as comandas foram feitas</b> e clique nesse
          favorito. Um arquivo será baixado.
        </li>
        <li>Volte aqui e escolha o arquivo baixado:</li>
      </ol>
      <Button variant="outline" onClick={onPick} disabled={busy}>
        <Upload className="h-4 w-4 mr-1" /> Importar arquivo da versão antiga
      </Button>
      <details className="mt-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Não dá para usar favoritos?</summary>
        <p className="mt-2">
          No site antigo, aperte <b>F12</b>, abra a aba <b>Console</b>, cole o código abaixo e
          aperte Enter (se o navegador pedir, digite <code>allow pasting</code> antes).
        </p>
        <textarea
          readOnly
          value={LEGACY_EXPORT_SNIPPET}
          onFocus={(e) => e.currentTarget.select()}
          className="mt-2 w-full h-20 rounded-md border bg-muted/40 p-2 font-mono text-[10px]"
        />
        <Button size="sm" variant="ghost" className="mt-1" onClick={copyCode}>
          <Copy className="h-3.5 w-3.5 mr-1" /> Copiar código
        </Button>
      </details>
    </div>
  );
}
