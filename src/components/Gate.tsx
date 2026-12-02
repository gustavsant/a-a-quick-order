import { useEffect, useState } from "react";
import { Loader2, Lock, WifiOff } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { useBootstrap, useSettingsQuery } from "@/lib/queries";
import { SyncProvider } from "@/lib/sync";
import { applyBranding, applyTheme } from "@/lib/theme";
import { SetupWizard } from "./SetupWizard";

function Splash({ children }: { children?: React.ReactNode }) {
  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ background: "var(--gradient-hero)" }}
    >
      <div className="w-full max-w-sm rounded-sm bg-card text-card-foreground p-8 shadow-[var(--shadow-lg)] text-center">
        {children ?? <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />}
      </div>
    </div>
  );
}

function ServerUnreachable() {
  const host = typeof location !== "undefined" ? location.host : "";
  return (
    <Splash>
      <WifiOff className="h-10 w-10 mx-auto text-destructive mb-3" />
      <h1 className="font-display text-3xl">Sem conexão com o restaurante</h1>
      <p className="text-sm text-muted-foreground mt-2">
        Este aparelho não está conseguindo falar com o computador do restaurante
        {host ? (
          <>
            {" "}
            (<strong className="text-foreground whitespace-nowrap">{host}</strong>)
          </>
        ) : null}
        .
      </p>
      <ul className="text-left text-sm mt-4 space-y-2 border-t border-border pt-4">
        <li>• O computador está ligado, com a janela do sistema aberta?</li>
        <li>• Este celular está no mesmo Wi-Fi do computador (não na rede de visitantes)?</li>
        <li>
          • Desligue os <strong>dados móveis (4G)</strong> e a VPN e tente de novo — o celular pode
          estar usando o 4G em vez do Wi-Fi.
        </li>
      </ul>
      <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground mt-5">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Tentando reconectar…
      </div>
    </Splash>
  );
}

function PinScreen({ storeName, logoVersion }: { storeName: string; logoVersion: number }) {
  const qc = useQueryClient();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth", { method: "POST", body: { pin } });
      await qc.invalidateQueries();
    } catch (err) {
      setError(errorMessage(err));
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Splash>
      {logoVersion ? (
        <img
          src={`/api/logo?v=${logoVersion}`}
          alt=""
          className="h-16 mx-auto mb-3 object-contain"
        />
      ) : (
        <Lock className="h-10 w-10 mx-auto text-primary mb-3" />
      )}
      <h1 className="font-display text-3xl">{storeName}</h1>
      <p className="text-sm text-muted-foreground mt-1">Digite o PIN de acesso do restaurante</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <Input
          autoFocus
          inputMode="numeric"
          type="password"
          maxLength={8}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          className="h-14 text-center text-2xl tracking-[0.5em]"
          aria-label="PIN"
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full h-12" disabled={pin.length < 4 || busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Entrar"}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground mt-4">
        O PIN é definido no computador do restaurante, em Configurações → Aparelhos.
      </p>
    </Splash>
  );
}

function SetupGate({ children }: { children: React.ReactNode }) {
  const settings = useSettingsQuery();
  const s = settings.data;

  useEffect(() => {
    if (!s) return;
    applyTheme(s.themeHue);
    applyBranding(s.storeName, s.logoVersion);
  }, [s?.themeHue, s?.storeName, s?.logoVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!s) return settings.isError ? <ServerUnreachable /> : <Splash />;
  if (!s.setupDone) return <SetupWizard />;
  return <>{children}</>;
}

/**
 * Antes de mostrar o app: confere conexão com o servidor, pede o PIN (se
 * houver) e, numa instalação nova, abre o assistente de configuração.
 */
export function Gate({ children }: { children: React.ReactNode }) {
  const boot = useBootstrap();
  const b = boot.data;

  useEffect(() => {
    if (b) applyTheme(b.themeHue);
  }, [b?.themeHue]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!b) return boot.failureCount > 0 ? <ServerUnreachable /> : <Splash />;
  if (!b.authorized) return <PinScreen storeName={b.storeName} logoVersion={b.logoVersion} />;
  return (
    <SyncProvider>
      <SetupGate>{children}</SetupGate>
    </SyncProvider>
  );
}
