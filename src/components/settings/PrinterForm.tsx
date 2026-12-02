import { useEffect, useState } from "react";
import { Globe, Loader2, Monitor, Printer, RefreshCw, Save, Usb, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useBootstrap, useSaveSettings, useSettings } from "@/lib/queries";
import type { PrinterSettings, PrintJob } from "@/lib/types";

const TYPES: {
  value: PrinterSettings["type"];
  title: string;
  desc: string;
  icon: typeof Printer;
}[] = [
  {
    value: "system",
    title: "USB / instalada neste PC",
    desc: "Impressora ligada no computador-servidor",
    icon: Usb,
  },
  {
    value: "network",
    title: "Impressora de rede",
    desc: "Cabo de rede ou Wi-Fi (IP)",
    icon: Globe,
  },
  { value: "none", title: "Janela do navegador", desc: "Sem impressão direta", icon: Monitor },
  { value: "device", title: "Avançado", desc: "Porta serial / dispositivo", icon: Wrench },
];

export function PrinterForm() {
  const settings = useSettings();
  const save = useSaveSettings();
  const { data: boot } = useBootstrap();
  const [draft, setDraft] = useState<PrinterSettings>(settings.printer);
  const [systemPrinters, setSystemPrinters] = useState<string[] | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings.printer);

  // alteração vinda de outro aparelho: atualiza se não houver edição local
  useEffect(() => {
    if (!dirty) setDraft(settings.printer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.printer]);

  const set = (patch: Partial<PrinterSettings>) => setDraft((d) => ({ ...d, ...patch }));

  async function loadPrinters() {
    setLoadingList(true);
    try {
      const r = await api<{ printers: string[] }>("/api/printers");
      setSystemPrinters(r.printers);
      if (!draft.name && r.printers.length === 1) set({ name: r.printers[0] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    if (draft.type === "system" && systemPrinters === null) void loadPrinters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.type]);

  async function test() {
    setTesting(true);
    try {
      await api<PrintJob>("/api/printer/test", { method: "POST", body: { printer: draft } });
      toast.success("Teste enviado para a impressora", {
        description: "Se os acentos saírem errados, troque a opção de acentuação.",
      });
    } catch (e) {
      const job = e instanceof ApiError ? (e.data as PrintJob | undefined) : undefined;
      toast.error("Falha no teste de impressão", {
        description: job?.error ?? errorMessage(e),
        duration: 8000,
      });
    } finally {
      setTesting(false);
    }
  }

  async function submit() {
    setSaving(true);
    try {
      await save({ printer: draft });
      toast.success("Impressora salva");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const canTest =
    (draft.type === "network" && draft.host.trim()) ||
    (draft.type === "system" && draft.name.trim()) ||
    (draft.type === "device" && draft.path.trim());

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2">
        {TYPES.map((t) => {
          const Icon = t.icon;
          const active = draft.type === t.value;
          return (
            <button
              key={t.value}
              type="button"
              onClick={() => set({ type: t.value })}
              className={`text-left rounded-xl border-2 p-3 transition ${active ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"}`}
            >
              <Icon
                className={`h-5 w-5 mb-1 ${active ? "text-primary" : "text-muted-foreground"}`}
              />
              <div className="font-semibold text-sm leading-tight">{t.title}</div>
              <div className="text-xs text-muted-foreground">{t.desc}</div>
            </button>
          );
        })}
      </div>

      {draft.type === "none" && (
        <p className="text-sm text-muted-foreground">
          Sem impressora direta, o botão "Imprimir" abre a janela de impressão do aparelho que pediu
          (como antes). Para que pedidos feitos no celular saiam sozinhos na impressora do balcão,
          configure a impressora aqui.
        </p>
      )}

      {draft.type === "system" && (
        <div className="space-y-2">
          <Label>Impressora</Label>
          <div className="flex gap-2">
            {systemPrinters && systemPrinters.length > 0 ? (
              <select
                className="flex-1 h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
              >
                <option value="">Escolha…</option>
                {[...new Set([...(draft.name ? [draft.name] : []), ...systemPrinters])].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                className="flex-1"
                placeholder="Nome exato da impressora no computador"
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            )}
            <Button
              variant="outline"
              size="icon"
              onClick={loadPrinters}
              disabled={loadingList}
              aria-label="Atualizar lista"
            >
              <RefreshCw className={`h-4 w-4 ${loadingList ? "animate-spin" : ""}`} />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            A impressora precisa estar instalada no computador-servidor
            {boot?.isServer ? " (este computador)" : ""}. No Windows, use o driver do fabricante ou
            o driver "Generic / Text Only". Os dados são enviados direto (modo RAW), sem a janela de
            impressão.
          </p>
        </div>
      )}

      {draft.type === "network" && (
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <div>
            <Label>IP da impressora</Label>
            <Input
              placeholder="192.168.0.50"
              value={draft.host}
              onChange={(e) => set({ host: e.target.value.trim() })}
            />
          </div>
          <div>
            <Label>Porta</Label>
            <Input
              type="number"
              value={draft.port}
              onChange={(e) => set({ port: Number(e.target.value) || 9100 })}
            />
          </div>
          <p className="col-span-2 text-xs text-muted-foreground">
            O IP aparece no cupom de auto-teste da impressora (segure o botão FEED ao ligar). A
            porta quase sempre é 9100.
          </p>
        </div>
      )}

      {draft.type === "device" && (
        <div>
          <Label>Caminho do dispositivo</Label>
          <Input
            placeholder={
              boot?.isServer && navigator.userAgent.includes("Windows")
                ? "\\\\.\\COM3"
                : "/dev/usb/lp0"
            }
            value={draft.path}
            onChange={(e) => set({ path: e.target.value })}
          />
          <p className="text-xs text-muted-foreground mt-1">
            Ex.: impressora Bluetooth/serial pareada como COM3 no Windows (\\.\COM3), ou
            /dev/usb/lp0 no Linux.
          </p>
        </div>
      )}

      {draft.type !== "none" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Largura do papel</Label>
              <select
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={draft.paperWidth}
                onChange={(e) => set({ paperWidth: Number(e.target.value) as 58 | 80 })}
              >
                <option value={58}>58 mm (32 colunas)</option>
                <option value={80}>80 mm (48 colunas)</option>
              </select>
            </div>
            <div>
              <Label>Acentuação</Label>
              <select
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={draft.encoding}
                onChange={(e) => set({ encoding: e.target.value as PrinterSettings["encoding"] })}
              >
                <option value="cp850">Padrão (CP850)</option>
                <option value="cp860">Português (CP860)</option>
                <option value="ascii">Sem acentos</option>
              </select>
            </div>
            <div>
              <Label>Vias por comanda</Label>
              <select
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={draft.copies}
                onChange={(e) => set({ copies: Number(e.target.value) })}
              >
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "via" : "vias"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border p-3">
            <Toggle
              checked={draft.autoPrint}
              onChange={(v) => set({ autoPrint: v })}
              title="Imprimir toda comanda nova automaticamente"
              desc="Qualquer comanda criada (no PC ou no celular) sai na impressora na hora."
            />
            <Toggle
              checked={draft.printLogo}
              onChange={(v) => set({ printLogo: v })}
              title="Imprimir logo"
            />
            <Toggle
              checked={draft.printWhatsappText}
              onChange={(v) => set({ printWhatsappText: v })}
              title="Imprimir texto original do WhatsApp"
            />
            <Toggle
              checked={draft.cut}
              onChange={(v) => set({ cut: v })}
              title="Cortar o papel no final"
              desc="Desative se sua impressora não tem guilhotina."
            />
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2 justify-end">
        {draft.type !== "none" && (
          <Button variant="outline" onClick={test} disabled={!canTest || testing}>
            {testing ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <Printer className="h-4 w-4 mr-1" />
            )}
            Imprimir teste
          </Button>
        )}
        <Button onClick={submit} disabled={!dirty || saving}>
          <Save className="h-4 w-4 mr-1" /> Salvar impressora
        </Button>
      </div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  title,
  desc,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  desc?: string;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <Switch checked={checked} onCheckedChange={onChange} className="mt-0.5" />
      <span>
        <span className="text-sm font-medium block">{title}</span>
        {desc && <span className="text-xs text-muted-foreground">{desc}</span>}
      </span>
    </label>
  );
}
