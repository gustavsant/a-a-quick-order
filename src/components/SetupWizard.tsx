import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Smartphone,
  Sparkles,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/api";
import { useBootstrap, useSaveSettings, useSettings } from "@/lib/queries";
import type { Product } from "@/lib/types";
import { BackupPanel } from "./settings/BackupPanel";
import { HuePicker, LogoPicker } from "./settings/BrandingPickers";
import { ConnectPhones, PinSettings } from "./settings/DevicesPanel";
import { ProductsEditor } from "./settings/ProductsEditor";

const STEPS = [
  { title: "Sua loja", icon: Store },
  { title: "Produtos", icon: UtensilsCrossed },
  { title: "Celulares", icon: Smartphone },
] as const;

/** Primeira execução de uma instalação nova: deixa a loja com a sua cara. */
export function SetupWizard() {
  const settings = useSettings();
  const save = useSaveSettings();
  const { data: boot } = useBootstrap();
  const [step, setStep] = useState(0);
  const [storeName, setStoreName] = useState(
    settings.storeName === "Minha Loja" ? "" : settings.storeName,
  );
  const [footerText, setFooterText] = useState(settings.footerText);
  const [firstNumber, setFirstNumber] = useState(settings.nextOrderNumber);
  const [products, setProducts] = useState<Product[]>(settings.products);
  const [busy, setBusy] = useState(false);

  async function next() {
    setBusy(true);
    try {
      if (step === 0) {
        if (!storeName.trim()) {
          toast.error("Dê um nome para a loja");
          return;
        }
        await save({ storeName: storeName.trim(), footerText, nextOrderNumber: firstNumber });
      } else if (step === 1) {
        const clean = products.filter((p) => p.name.trim());
        if (!clean.length) {
          toast.error("Cadastre pelo menos um produto");
          return;
        }
        await save({ products: clean.map((p) => ({ ...p, name: p.name.trim() })) });
      } else {
        await save({ setupDone: true });
        toast.success("Tudo pronto! Boas vendas 🎉");
        return;
      }
      setStep((s) => s + 1);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen p-4 lg:p-10" style={{ background: "var(--gradient-hero)" }}>
      <div className="max-w-2xl mx-auto">
        <div className="text-white mb-6 flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-white/15 flex items-center justify-center">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display font-bold text-2xl lg:text-3xl leading-tight">
              Vamos configurar sua loja
            </h1>
            <p className="text-white/75 text-sm">
              Leva um minuto. Tudo pode ser mudado depois em Configurações.
            </p>
          </div>
        </div>

        <ol className="flex gap-2 mb-4">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <li
                key={s.title}
                className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
                  i === step
                    ? "bg-white text-primary"
                    : i < step
                      ? "bg-white/30 text-white"
                      : "bg-white/10 text-white/70"
                }`}
              >
                {i < step ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                <span className="truncate">{s.title}</span>
              </li>
            );
          })}
        </ol>

        <div className="rounded-3xl bg-card text-card-foreground p-5 lg:p-7 shadow-[var(--shadow-lg)] space-y-5">
          {step === 0 && (
            <>
              <div>
                <Label htmlFor="store">Nome da loja</Label>
                <Input
                  id="store"
                  autoFocus
                  className="h-12 text-lg mt-1"
                  placeholder="Ex: Açaí do Porto"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                />
              </div>
              <div>
                <Label>Logo</Label>
                <div className="mt-2">
                  <LogoPicker />
                </div>
              </div>
              <div>
                <Label>Cor do sistema</Label>
                <div className="mt-2">
                  <HuePicker />
                </div>
              </div>
              <div className="grid sm:grid-cols-[1fr_10rem] gap-3">
                <div>
                  <Label>Mensagem no fim do recibo</Label>
                  <Textarea
                    rows={2}
                    className="mt-1"
                    value={footerText}
                    onChange={(e) => setFooterText(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Nº da primeira comanda</Label>
                  <Input
                    type="number"
                    min={1}
                    className="mt-1"
                    value={firstNumber}
                    onChange={(e) => setFirstNumber(Math.max(1, Number(e.target.value) || 1))}
                  />
                </div>
              </div>
              <details className="rounded-xl border p-3">
                <summary className="text-sm font-medium cursor-pointer">
                  Já tenho um backup ou usava a versão antiga
                </summary>
                <div className="mt-3">
                  <BackupPanel compact />
                </div>
              </details>
            </>
          )}

          {step === 1 && (
            <>
              <div>
                <h2 className="font-display font-bold text-lg">O que você vende?</h2>
                <p className="text-sm text-muted-foreground">
                  Esses produtos viram botões rápidos na tela de nova comanda. Use "preço livre"
                  para itens montados na hora.
                </p>
              </div>
              <ProductsEditor value={products} onChange={setProducts} />
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <h2 className="font-display font-bold text-lg">Fazer pedidos pelo celular</h2>
                <p className="text-sm text-muted-foreground">
                  Este computador é o servidor da loja. Os celulares conectados no mesmo Wi-Fi viram
                  "garçons": tudo que é feito neles aparece aqui na hora — e vice-versa.
                </p>
              </div>
              <ConnectPhones />
              {boot?.isServer && (
                <div className="border-t pt-4">
                  <h3 className="font-semibold text-sm mb-2">PIN de acesso (recomendado)</h3>
                  <PinSettings />
                </div>
              )}
              <p className="text-sm rounded-xl bg-muted/60 p-3">
                Para imprimir direto na impressora térmica (sem janela de impressão), vá em{" "}
                <strong>Configurações → Impressora</strong> depois de terminar.
              </p>
            </>
          )}

          <div className="flex justify-between pt-2">
            <Button
              variant="ghost"
              onClick={() => setStep((s) => s - 1)}
              disabled={step === 0 || busy}
            >
              <ArrowLeft className="h-4 w-4 mr-1" /> Voltar
            </Button>
            <Button onClick={next} disabled={busy} className="min-w-36">
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : step === STEPS.length - 1 ? (
                <>
                  Começar a usar <Check className="h-4 w-4 ml-1" />
                </>
              ) : (
                <>
                  Continuar <ArrowRight className="h-4 w-4 ml-1" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
