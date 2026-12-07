import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { renderSVG } from "uqr";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { wifiQrText } from "@/lib/digital-menu";
import { useMenuLinks } from "@/lib/menu-links";
import { useSettings } from "@/lib/queries";

type Search = { alvo?: "internet" | "local"; wifi?: boolean };

/**
 * Folha A4 com 4 cartões de QR code do cardápio digital, para recortar e pôr
 * nas mesas. ?alvo=internet|local escolhe o endereço; ?wifi=false tira o
 * QR code do Wi-Fi.
 */
export const Route = createFileRoute("/cardapio-qr")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(s.alvo === "internet" || s.alvo === "local" ? { alvo: s.alvo } : {}),
    ...(s.wifi === false || s.wifi === "false" ? { wifi: false } : {}),
  }),
  component: QrSheetPage,
});

// a impressão normal do sistema é a bobina de 58 mm; esta página imprime em A4
const PRINT_CSS = `
@media print {
  @page { size: A4 portrait; margin: 10mm; }
  .qr-page, .qr-scroll, .qr-paper {
    padding: 0 !important; margin: 0 !important; min-height: 0 !important;
    width: auto !important; overflow: visible !important;
    background: none !important; box-shadow: none !important;
  }
  .qr-sheet, .qr-sheet * { visibility: visible !important; }
  .qr-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;

function QrSheetPage() {
  const { alvo, wifi = true } = Route.useSearch();
  const navigate = useNavigate({ from: "/cardapio-qr" });
  const settings = useSettings();
  const links = useMenuLinks();
  const target = alvo === "local" || !links.internet ? "local" : "internet";
  const url = target === "internet" ? links.internet : links.local;
  const wifiName = settings.menu.wifiName;
  const showWifi = wifi && !!wifiName;

  const menuSvg = useMemo(() => (url ? renderSVG(url, { border: 0, ecc: "M" }) : ""), [url]);
  const wifiSvg = useMemo(
    () =>
      showWifi && wifiName
        ? renderSVG(wifiQrText(wifiName, settings.menu.wifiPassword), { border: 0, ecc: "M" })
        : "",
    [showWifi, wifiName, settings.menu.wifiPassword],
  );

  useEffect(() => {
    document.title = `QR code do cardápio · ${settings.storeName}`;
  }, [settings.storeName]);

  const card = url ? (
    <TableCard
      storeName={settings.storeName}
      logoVersion={settings.logoVersion}
      hue={settings.themeHue}
      menuSvg={menuSvg}
      url={url}
      local={target === "local"}
      wifi={
        showWifi
          ? { svg: wifiSvg, name: wifiName!, password: settings.menu.wifiPassword }
          : undefined
      }
    />
  ) : null;

  return (
    <div className="qr-page min-h-screen bg-muted/40 p-4 sm:p-8">
      <style>{PRINT_CSS}</style>
      <div className="no-print max-w-[210mm] mx-auto mb-4 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          onClick={() => navigate({ to: "/configuracoes", search: { aba: "digital" } })}
        >
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Button>
        {links.internet && links.local && (
          <div
            role="radiogroup"
            aria-label="O QR code abre"
            className="flex border border-border rounded-sm bg-background text-xs"
          >
            {(
              [
                ["internet", "Site na internet"],
                ["local", "Wi-Fi do restaurante"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={target === k}
                onClick={() => navigate({ search: (s) => ({ ...s, alvo: k }), replace: true })}
                className={`h-9 px-3 transition-colors ${target === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {wifiName && (
          <label className="flex items-center gap-2 text-xs px-2">
            <Switch
              checked={showWifi}
              onCheckedChange={(v) =>
                navigate({
                  search: (s) => ({ ...s, wifi: v ? undefined : false }),
                  replace: true,
                })
              }
            />
            QR code do Wi-Fi
          </label>
        )}
        <Button className="ml-auto" onClick={() => window.print()} disabled={!url}>
          <Printer className="h-4 w-4" /> Imprimir
        </Button>
      </div>
      <p className="no-print max-w-[210mm] mx-auto mb-4 text-xs text-muted-foreground">
        Folha A4 com 4 cartões: recorte nas linhas tracejadas. Na janela de impressão, deixe a
        escala em 100% (ou “Tamanho real”) e escolha a impressora comum, não a térmica.
      </p>
      {url ? (
        <div className="qr-scroll overflow-x-auto pb-4">
          <div
            className="qr-paper mx-auto bg-white shadow-[var(--shadow-lg)]"
            style={{ width: "210mm", minHeight: "297mm", padding: "10mm" }}
          >
            {/* 275 mm e não 277: sobra para arredondamentos não criarem uma 2ª folha */}
            <div
              className="qr-sheet grid grid-cols-2 grid-rows-2 text-black"
              style={{ width: "190mm", height: "275mm", gap: "4mm" }}
            >
              {card}
              {card}
              {card}
              {card}
            </div>
          </div>
        </div>
      ) : (
        <p className="text-center text-muted-foreground py-12">
          {links.loading ? "Carregando…" : "Sem endereço do cardápio para gerar o QR code."}
        </p>
      )}
    </div>
  );
}

function TableCard({
  storeName,
  logoVersion,
  hue,
  menuSvg,
  url,
  local,
  wifi,
}: {
  storeName: string;
  logoVersion: number;
  hue: number;
  menuSvg: string;
  url: string;
  local: boolean;
  wifi?: { svg: string; name: string; password?: string };
}) {
  const accent = `oklch(0.42 0.1 ${hue})`;
  const shown = url.replace(/^https?:\/\//, "");
  return (
    <div
      className="flex flex-col items-center text-center overflow-hidden"
      style={{
        border: "0.3mm dashed #b5b5b5",
        borderRadius: "3mm",
        padding: wifi ? "6mm 6mm 5mm" : "9mm 6mm 7mm",
        gap: "2mm",
      }}
    >
      {logoVersion ? (
        <img
          src={`/api/logo?v=${logoVersion}`}
          alt=""
          style={{ height: wifi ? "14mm" : "17mm", maxWidth: "45mm", objectFit: "contain" }}
        />
      ) : null}
      <div className="font-display" style={{ fontSize: "19pt", lineHeight: 1.05 }}>
        {storeName}
      </div>
      <div
        style={{
          fontSize: "7pt",
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: accent,
          fontWeight: 600,
        }}
      >
        Cardápio digital · Digital menu
      </div>
      <div
        className="[&>svg]:w-full [&>svg]:h-full"
        style={{
          width: wifi ? "44mm" : "52mm",
          height: wifi ? "44mm" : "52mm",
          marginTop: "2mm",
        }}
        dangerouslySetInnerHTML={{ __html: menuSvg }}
      />
      <div style={{ fontSize: "9.5pt", fontWeight: 600, marginTop: "1mm" }}>
        Aponte a câmera do celular
      </div>
      <div style={{ fontSize: "8pt", fontStyle: "italic", color: "#555", marginTop: "-1.5mm" }}>
        Point your phone camera
      </div>
      <div
        className="font-mono"
        style={{ fontSize: "7pt", color: "#444", wordBreak: "break-all", lineHeight: 1.25 }}
      >
        {shown}
      </div>
      {local && (
        <div style={{ fontSize: "7pt", color: "#555", lineHeight: 1.3 }}>
          {wifi ? "Conecte-se antes no Wi-Fi abaixo" : "Conecte-se antes no Wi-Fi do restaurante"}
          <br />
          <span style={{ fontStyle: "italic" }}>
            {wifi ? "Connect to the Wi-Fi below first" : "Connect to our Wi-Fi first"}
          </span>
        </div>
      )}
      {wifi && (
        <div
          className="flex items-center text-left w-full"
          style={{
            marginTop: "auto",
            borderTop: "0.25mm solid #ddd",
            paddingTop: "3mm",
            gap: "4mm",
          }}
        >
          <div
            className="shrink-0 [&>svg]:w-full [&>svg]:h-full"
            style={{ width: "20mm", height: "20mm" }}
            dangerouslySetInnerHTML={{ __html: wifi.svg }}
          />
          <div className="min-w-0" style={{ fontSize: "8pt", lineHeight: 1.35 }}>
            <div
              style={{
                fontSize: "6.5pt",
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: accent,
                fontWeight: 600,
              }}
            >
              Wi-Fi
            </div>
            <div className="break-words">
              Rede · <span style={{ fontStyle: "italic" }}>Network</span>:{" "}
              <strong>{wifi.name}</strong>
            </div>
            {wifi.password ? (
              <div className="break-words">
                Senha · <span style={{ fontStyle: "italic" }}>Password</span>:{" "}
                <strong>{wifi.password}</strong>
              </div>
            ) : (
              <div>
                Rede aberta · <span style={{ fontStyle: "italic" }}>Open network</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
