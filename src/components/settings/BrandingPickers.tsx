import { useRef, useState } from "react";
import { Check, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { prepareLogo, rasterToDataUrl } from "@/lib/logo";
import { useSaveSettings, useSettings } from "@/lib/queries";
import { applyTheme, THEME_PRESETS } from "@/lib/theme";
import type { Settings } from "@/lib/types";
import { useQueryClient } from "@tanstack/react-query";

/** Envia/remove o logo na hora (vale para todos os aparelhos). */
export function LogoPicker() {
  const settings = useSettings();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [printPreview, setPrintPreview] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const { dataUrl, raster } = await prepareLogo(file);
      const s = await api<Settings>("/api/logo", { method: "PUT", body: { dataUrl, raster } });
      qc.setQueryData(["settings"], s);
      setPrintPreview(rasterToDataUrl(raster));
      toast.success("Logo atualizado");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove() {
    try {
      const s = await api<Settings>("/api/logo", { method: "DELETE" });
      qc.setQueryData(["settings"], s);
      setPrintPreview(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 flex-wrap">
        <div className="h-20 w-20 rounded-xl bg-muted border flex items-center justify-center overflow-hidden">
          {settings.logoVersion ? (
            <img
              src={`/api/logo?v=${settings.logoVersion}`}
              alt="logo"
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <span className="text-xs text-muted-foreground">sem logo</span>
          )}
        </div>
        {printPreview && (
          <div className="text-center">
            <div className="h-20 w-20 rounded-xl border bg-white flex items-center justify-center overflow-hidden">
              <img
                src={printPreview}
                alt="como sai impresso"
                className="max-h-full max-w-full"
                style={{ imageRendering: "pixelated" }}
              />
            </div>
            <div className="text-[10px] text-muted-foreground mt-1">na impressora</div>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <Upload className="h-4 w-4 mr-1" />
            )}
            {settings.logoVersion ? "Trocar" : "Enviar logo"}
          </Button>
          {!!settings.logoVersion && (
            <Button variant="ghost" size="icon" onClick={remove} aria-label="Remover logo">
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground mt-2">
        PNG, JPG ou SVG. Logos com fundo branco ou transparente saem melhor na impressora térmica.
      </p>
    </div>
  );
}

/** Cor principal do sistema — aplicada na hora em todos os aparelhos. */
export function HuePicker() {
  const settings = useSettings();
  const save = useSaveSettings();
  const [hue, setHue] = useState(settings.themeHue);

  async function commit(h: number) {
    setHue(h);
    applyTheme(h);
    try {
      await save({ themeHue: h });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {THEME_PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => commit(p.hue)}
            className="group flex flex-col items-center gap-1"
            title={p.name}
          >
            <span
              className="h-9 w-9 rounded-full flex items-center justify-center ring-offset-2 ring-offset-background transition"
              style={{
                background: `linear-gradient(135deg, oklch(0.42 0.18 ${p.hue}), oklch(0.62 0.22 ${p.hue + 5}))`,
                boxShadow:
                  Math.round(hue) === p.hue
                    ? `0 0 0 2px var(--background), 0 0 0 4px oklch(0.42 0.18 ${p.hue})`
                    : undefined,
              }}
            >
              {Math.round(hue) === p.hue && <Check className="h-4 w-4 text-white" />}
            </span>
            <span className="text-[10px] text-muted-foreground">{p.name}</span>
          </button>
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={360}
        value={hue}
        aria-label="Ajuste fino da cor"
        onChange={(e) => {
          const h = Number(e.target.value);
          setHue(h);
          applyTheme(h);
        }}
        onPointerUp={() => commit(hue)}
        onKeyUp={() => commit(hue)}
        className="w-full h-3 rounded-full appearance-none cursor-pointer"
        style={{
          background:
            "linear-gradient(90deg, oklch(0.55 0.2 0), oklch(0.55 0.2 60), oklch(0.55 0.2 120), oklch(0.55 0.2 180), oklch(0.55 0.2 240), oklch(0.55 0.2 300), oklch(0.55 0.2 360))",
        }}
      />
    </div>
  );
}
