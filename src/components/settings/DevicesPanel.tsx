import { useMemo, useState } from "react";
import { Copy, KeyRound, Laptop, Lock, Monitor, Smartphone, Unlock } from "lucide-react";
import { renderSVG } from "uqr";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";
import { getDeviceId, getDeviceName, setDeviceName } from "@/lib/device";
import { useBootstrap, useServerInfo, useSettings } from "@/lib/queries";
import { useSync } from "@/lib/sync";

/** QR code + endereço para abrir o sistema nos celulares. */
export function ConnectPhones() {
  const { data: info } = useServerInfo();
  const { data: boot } = useBootstrap();
  const [idx, setIdx] = useState(0);
  const urls = info?.urls ?? [];
  // quem já está acessando por IP vê esse mesmo endereço
  const current =
    typeof location !== "undefined" && !/^(localhost|127\.)/.test(location.hostname)
      ? location.origin
      : undefined;
  const list = current && !urls.includes(current) ? [current, ...urls] : urls;
  const url = list[Math.min(idx, list.length - 1)];
  const netOf = (u: string) => info?.networks?.find((n) => n.url === u);
  const KIND: Record<string, string> = {
    wifi: "Wi-Fi",
    ethernet: "Cabo",
    tethering: "USB",
    vpn: "VPN",
  };
  const svg = useMemo(() => (url ? renderSVG(url, { border: 1, ecc: "M" }) : ""), [url]);

  if (!info) return <div className="text-sm text-muted-foreground">Carregando…</div>;
  if (!url)
    return (
      <div className="text-sm text-muted-foreground">
        Este computador não parece estar conectado a uma rede. Conecte-o ao Wi-Fi/roteador do
        restaurante para usar os celulares.
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
        <div
          className="bg-white p-2 rounded-xl border w-44 h-44 shrink-0 [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <div className="space-y-2 text-sm min-w-0">
          <p>
            No celular, conecte no <strong>mesmo Wi-Fi</strong> deste computador e aponte a câmera
            para o código (ou digite o endereço abaixo no navegador).
          </p>
          <p className="text-xs text-muted-foreground">
            Dica: no celular, use "Adicionar à tela inicial" para abrir como um app.
            {boot?.authRequired ? " O celular vai pedir o PIN de acesso uma vez." : ""}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <code className="flex-1 px-3 py-2 rounded-lg bg-muted font-semibold text-base whitespace-nowrap overflow-x-auto">
          {url}
        </code>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Copiar endereço"
          onClick={() =>
            navigator.clipboard?.writeText(url).then(() => toast.success("Endereço copiado"))
          }
        >
          <Copy className="h-4 w-4" />
        </Button>
      </div>
      {info.mdnsUrl && (
        <div className="text-sm">
          <div className="text-xs text-muted-foreground">
            Endereço fixo — funciona no iPhone e em computadores e não muda se o IP mudar:
          </div>
          <code className="mt-1 inline-block max-w-full px-2 py-1 rounded-md bg-muted text-xs font-semibold break-all">
            {info.mdnsUrl}
          </code>
        </div>
      )}
      {list.length > 1 && (
        <div className="flex flex-wrap gap-1 items-center">
          <span className="text-xs text-muted-foreground mr-1">Outras redes:</span>
          {list.map((u, i) => {
            const n = netOf(u);
            const kind = n && KIND[n.kind];
            return (
              <button
                key={u}
                onClick={() => setIdx(i)}
                className={`text-xs px-2 py-1 rounded-md border ${i === idx ? "bg-primary text-primary-foreground" : "bg-background"}`}
              >
                {u.replace("http://", "")}
                {kind && <span className="opacity-70"> · {kind}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** PIN de acesso para os celulares (só pode ser alterado no computador-servidor). */
export function PinSettings() {
  const settings = useSettings();
  const { data: boot } = useBootstrap();
  const qc = useQueryClient();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(value: string | null) {
    setBusy(true);
    try {
      await api("/api/pin", { method: "PUT", body: { pin: value } });
      await qc.invalidateQueries({ queryKey: ["settings"] });
      await qc.invalidateQueries({ queryKey: ["bootstrap"] });
      setPin("");
      toast.success(value ? "PIN definido. Os celulares vão pedir o PIN." : "PIN removido");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm">
        {settings.pinEnabled ? (
          <>
            <Lock className="h-4 w-4 text-[color:var(--success)]" /> PIN ativo — celulares precisam
            do PIN para entrar.
          </>
        ) : (
          <>
            <Unlock className="h-4 w-4 text-orange-500" /> Sem PIN — qualquer aparelho no Wi-Fi do
            restaurante pode abrir o sistema.
          </>
        )}
      </div>
      {boot?.isServer ? (
        <div className="flex flex-wrap gap-2">
          <Input
            className="w-40 h-10"
            inputMode="numeric"
            placeholder="Novo PIN (4–8 números)"
            value={pin}
            maxLength={8}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          />
          <Button onClick={() => save(pin)} disabled={busy || pin.length < 4}>
            <KeyRound className="h-4 w-4 mr-1" />{" "}
            {settings.pinEnabled ? "Trocar PIN" : "Definir PIN"}
          </Button>
          {settings.pinEnabled && (
            <Button variant="ghost" onClick={() => save(null)} disabled={busy}>
              Remover PIN
            </Button>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          O PIN só pode ser alterado no computador-servidor.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Trocar ou remover o PIN desconecta todos os celulares. O computador-servidor nunca pede PIN.
      </p>
    </div>
  );
}

export function ThisDevice() {
  const [name, setName] = useState(getDeviceName());
  async function save() {
    const n = name.trim();
    if (!n) return;
    setDeviceName(n);
    try {
      await api("/api/devices/me", { method: "PUT", body: { name: n } });
      toast.success("Nome salvo");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  return (
    <div>
      <Label>Nome deste aparelho</Label>
      <div className="flex gap-2 mt-1">
        <Input
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: Celular do caixa"
        />
        <Button variant="outline" onClick={save}>
          Salvar
        </Button>
      </div>
      <p className="text-xs text-muted-foreground mt-1">
        Aparece na lista de aparelhos e nas comandas criadas aqui.
      </p>
    </div>
  );
}

export function ConnectedDevices() {
  const { devices, status } = useSync();
  const me = getDeviceId();
  return (
    <ul className="divide-y rounded-xl border">
      {status !== "online" && (
        <li className="p-3 text-sm text-muted-foreground">Reconectando ao servidor…</li>
      )}
      {devices.map((d) => {
        const Icon = d.isServer
          ? Monitor
          : /celular|iphone|android/i.test(d.name)
            ? Smartphone
            : Laptop;
        return (
          <li key={d.id} className="p-3 flex items-center gap-3">
            <Icon className="h-5 w-5 text-primary shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">
                {d.name}{" "}
                {d.id === me && <span className="text-xs text-muted-foreground">(este)</span>}
              </div>
              <div className="text-xs text-muted-foreground">
                {d.isServer ? "Computador-servidor" : d.ip} · desde{" "}
                {new Date(d.connectedAt).toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </div>
            </div>
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
          </li>
        );
      })}
    </ul>
  );
}
