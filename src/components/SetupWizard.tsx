import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Smartphone,
  ChefHat,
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
  { title: "Seu restaurante", icon: Store },
  { title: "Cardápio", icon: UtensilsCrossed },
  { title: "Celulares", icon: Smartphone },
] as const;

/** Primeira execução de uma instalação nova: deixa o restaurante com a sua cara. */
export function SetupWizard() {
  const settings = useSettings();
  const save = useSaveSettings();
  const { data: boot } = useBootstrap();
  const [step, setStep] = useState(0);
  const [storeName, setStoreName] = useState(
    ["Minha Loja", "Meu Restaurante"].includes(settings.storeName) ? "" : settings.storeName,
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
          toast.error("Dê um nome para o restaurante");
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
        toast.success("Tudo pronto. Bom serviço!");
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
          <div className="h-12 w-12 rounded-sm border border-[color:var(--gold)]/70 flex items-center justify-center shrink-0">
            <ChefHat className="h-6 w-6" style={{ color: "var(--gold)" }} />
          </div>
          <div>
            <h1 className="font-display text-3xl lg:text-[2.5rem] leading-tight">
              Vamos configurar seu restaurante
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
                className={`flex-1 border-b-2 px-1 py-2 text-[0.6875rem] font-medium uppercase tracking-[0.12em] flex items-center gap-2 ${
                  i === step
                    ? "border-[color:var(--gold)] text-[color:var(--gold)]"
                    : i < step
                      ? "border-white/40 text-white/85"
                      : "border-white/15 text-white/50"
                }`}
              >
                {i < step ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                <span className="truncate">{s.title}</span>
              </li>
            );
          })}
        </ol>

        <div className="rounded-sm bg-card text-card-foreground p-5 lg:p-8 shadow-[var(--shadow-lg)] space-y-5">
          {step === 0 && (
            <>
              <div>
                <Label htmlFor="store">Nome do restaurante</Label>
                <Input
                  id="store"
                  autoFocus
                  className="h-12 text-lg mt-1"
                  placeholder="Ex: Restaurante da Praça"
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
                <h2 className="font-display text-2xl">O que você serve?</h2>
                <p className="text-sm text-muted-foreground">
                  Os itens do cardápio viram botões rápidos para lançar nas comandas. Marque "Para
                  cozinha" nos pratos que devem sair impressos para a cozinha (com observação, ex.:
                  "sem sal"). Use "preço livre" para itens com valor definido na hora.
                </p>
              </div>
              <ProductsEditor value={products} onChange={setProducts} />
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <h2 className="font-display text-2xl">Fazer pedidos pelo celular</h2>
                <p className="text-sm text-muted-foreground">
                  Este computador é o servidor do restaurante. Os celulares conectados no mesmo
                  Wi-Fi viram "garçons": tudo que é feito neles aparece aqui na hora — e vice-versa.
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
