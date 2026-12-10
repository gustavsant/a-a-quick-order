import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Save,
  Store,
  UtensilsCrossed,
  QrCode,
  Printer,
  Smartphone,
  DatabaseBackup,
} from "lucide-react";
import { toast } from "sonner";
import { AdminGate, LockButton } from "@/components/AdminGate";
import { AppShell } from "@/components/AppShell";
import { BillPreview, TicketPreview } from "@/components/Receipt";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminPasswordSettings } from "@/components/settings/AdminPassword";
import { BackupPanel } from "@/components/settings/BackupPanel";
import { DigitalMenuTab } from "@/components/settings/DigitalMenuPanel";
import { ConnectionDoctor } from "@/components/settings/ConnectionDoctor";
import { HuePicker, LogoPicker } from "@/components/settings/BrandingPickers";
import {
  ConnectedDevices,
  ConnectPhones,
  PinSettings,
  ThisDevice,
} from "@/components/settings/DevicesPanel";
import { PrinterForm } from "@/components/settings/PrinterForm";
import { ProductsEditor } from "@/components/settings/ProductsEditor";
import { Section } from "@/components/settings/Section";
import { errorMessage } from "@/lib/api";
import { useBootstrap, useSaveSettings, useSettings } from "@/lib/queries";
import type { BillLang, KitchenTicket, Order, Product } from "@/lib/types";

const TABS = [
  { value: "loja", label: "Restaurante", icon: Store },
  { value: "produtos", label: "Cardápio", icon: UtensilsCrossed },
  { value: "digital", label: "Cardápio digital", icon: QrCode },
  { value: "impressora", label: "Impressora", icon: Printer },
  { value: "aparelhos", label: "Aparelhos", icon: Smartphone },
  { value: "backup", label: "Backup", icon: DatabaseBackup },
] as const;
type Tab = (typeof TABS)[number]["value"];

export const Route = createFileRoute("/configuracoes")({
  validateSearch: (s: Record<string, unknown>): { aba?: Tab } =>
    TABS.some((t) => t.value === s.aba) ? { aba: s.aba as Tab } : {},
  component: Configuracoes,
});

function Configuracoes() {
  const { aba = "loja" } = Route.useSearch();
  const navigate = useNavigate();

  return (
    <AppShell title="Configurações">
      <div className="p-4 lg:p-8 max-w-5xl mx-auto">
        <header className="mb-4 lg:mb-6">
          <h1 className="text-[2rem] lg:text-5xl font-display leading-tight">Configurações</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Valem para todos os aparelhos do restaurante — mudou aqui, muda em todos na hora.
          </p>
        </header>

        <Tabs
          value={aba}
          onValueChange={(v) =>
            navigate({ to: "/configuracoes", search: { aba: v as Tab }, replace: true })
          }
        >
          <TabsList className="w-full h-auto grid grid-cols-3 sm:grid-cols-6 mb-4">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <TabsTrigger
                  key={t.value}
                  value={t.value}
                  className="flex-col gap-1 py-2 text-[11px] sm:text-xs leading-tight whitespace-normal"
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </TabsTrigger>
              );
            })}
          </TabsList>
          <TabsContent value="loja">
            <StoreTab />
          </TabsContent>
          <TabsContent value="produtos">
            <ProductsTab />
          </TabsContent>
          <TabsContent value="digital">
            <DigitalMenuTab />
          </TabsContent>
          <TabsContent value="impressora">
            <PrinterTab />
          </TabsContent>
          <TabsContent value="aparelhos">
            <DevicesTab />
          </TabsContent>
          <TabsContent value="backup">
            {/* o backup tem todas as vendas: com senha do administrador, só depois da senha */}
            <AdminGate what="backup">
              <Section
                title="Backup e outra instalação"
                desc="Leve o restaurante para outro computador ou guarde uma cópia de segurança."
                action={<LockButton className="shrink-0" />}
              >
                <BackupPanel />
              </Section>
            </AdminGate>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}

function StoreTab() {
  const settings = useSettings();
  const save = useSaveSettings();
  const [storeName, setStoreName] = useState(settings.storeName);
  const [footerText, setFooterText] = useState(settings.footerText);
  const [footerTextEn, setFooterTextEn] = useState(settings.footerTextEn);
  const [nextNumber, setNextNumber] = useState<number | null>(null); // null = não mexeu
  const [rate, setRate] = useState(String(settings.serviceRate).replace(".", ","));
  const rateNum = Number(rate.replace(",", "."));
  const rateOk = rate.trim() !== "" && Number.isFinite(rateNum) && rateNum >= 0 && rateNum <= 100;
  const dirty =
    storeName !== settings.storeName ||
    footerText !== settings.footerText ||
    footerTextEn !== settings.footerTextEn ||
    nextNumber !== null ||
    (rateOk && rateNum !== settings.serviceRate);

  useEffect(() => {
    if (!dirty) {
      setStoreName(settings.storeName);
      setFooterText(settings.footerText);
      setFooterTextEn(settings.footerTextEn);
      setRate(String(settings.serviceRate).replace(".", ","));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.storeName, settings.footerText, settings.footerTextEn, settings.serviceRate]);

  async function submit() {
    if (!storeName.trim()) return toast.error("O nome do restaurante não pode ficar vazio");
    if (!rateOk) return toast.error("Taxa de serviço inválida (use de 0 a 100)");
    if (nextNumber !== null && nextNumber < settings.nextOrderNumber) {
      if (!confirm("Voltar a numeração pode gerar comandas com número repetido. Continuar?"))
        return;
    }
    try {
      await save({
        storeName: storeName.trim(),
        footerText,
        footerTextEn,
        serviceRate: Math.round(rateNum * 100) / 100,
        ...(nextNumber !== null ? { nextOrderNumber: nextNumber } : {}),
      });
      setNextNumber(null);
      toast.success("Dados do restaurante salvos");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
      <Section title="Identidade">
        <div className="space-y-4">
          <div>
            <Label>Nome do restaurante</Label>
            <Input
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              maxLength={80}
            />
          </div>
          <div>
            <Label>Texto no fim do recibo</Label>
            <Textarea
              rows={3}
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              placeholder="Obrigado pela preferência!"
            />
          </div>
          <div>
            <Label>Texto no fim da conferência em inglês</Label>
            <Textarea
              rows={2}
              value={footerTextEn}
              onChange={(e) => setFooterTextEn(e.target.value)}
              placeholder="Thank you for your visit!"
            />
          </div>
          <div>
            <Label>Taxa de serviço (%)</Label>
            <Input
              inputMode="decimal"
              className="w-40"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              aria-invalid={!rateOk}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Somada na conferência e ao fechar a conta. Use 0 para não cobrar.
            </p>
          </div>
          <div>
            <Label>Número da próxima comanda</Label>
            <Input
              type="number"
              min={1}
              className="w-40"
              value={nextNumber ?? settings.nextOrderNumber}
              onChange={(e) => setNextNumber(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <div className="flex justify-end">
            <Button onClick={submit} disabled={!dirty}>
              <Save className="h-4 w-4 mr-1" /> Salvar
            </Button>
          </div>
        </div>
      </Section>
      <div className="space-y-4 lg:space-y-6">
        <Section title="Logo" desc="Aparece no menu, no ícone do app e no recibo.">
          <LogoPicker />
        </Section>
        <Section title="Cor do sistema">
          <HuePicker />
        </Section>
      </div>
    </div>
  );
}

function ProductsTab() {
  const settings = useSettings();
  const save = useSaveSettings();
  const [products, setProducts] = useState<Product[]>(settings.products);
  const dirty = JSON.stringify(products) !== JSON.stringify(settings.products);

  useEffect(() => {
    if (!dirty) setProducts(settings.products);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.products]);

  async function submit() {
    const clean = products
      .filter((p) => p.name.trim())
      .map((p) => ({
        ...p,
        name: p.name.trim(),
        description: p.description?.trim() || undefined,
        descriptionEn: p.descriptionEn?.trim() || undefined,
      }));
    try {
      await save({ products: clean });
      setProducts(clean);
      toast.success("Cardápio salvo");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <Section
      title="Cardápio e preços"
      desc="Viram botões rápidos ao lançar na comanda. Marque “Cozinha” nos pratos que devem ser impressos como pedido para a cozinha. Em “Foto e descrição”, prepare cada prato para o cardápio digital."
    >
      <ProductsEditor value={products} onChange={setProducts} menuFields />
      <div className="sticky bottom-20 lg:bottom-4 mt-4 flex justify-end">
        <Button onClick={submit} disabled={!dirty} className="shadow-[var(--shadow-lg)]">
          <Save className="h-4 w-4 mr-1" /> Salvar cardápio
        </Button>
      </div>
    </Section>
  );
}

function PrinterTab() {
  const settings = useSettings();
  const [show, setShow] = useState<"pedido" | "conferencia">("pedido");
  const [lang, setLang] = useState<BillLang>("pt");
  const sample = useMemo(() => {
    const now = new Date().toISOString();
    const kitchen = settings.products.filter((p) => p.kitchen && !p.custom);
    const other = settings.products.filter((p) => !p.kitchen && !p.custom);
    const [a, b] = kitchen.length ? kitchen : settings.products;
    const c = other[0];
    const items = [
      a && {
        id: "1",
        productId: a.id,
        name: a.name,
        qty: 2,
        unitPrice: a.price || 30,
        kitchen: true,
      },
      b && {
        id: "2",
        productId: b.id,
        name: b.name,
        qty: 1,
        unitPrice: b.price || 18,
        kitchen: true,
        notes: "sem sal",
      },
      c && { id: "3", productId: c.id, name: c.name, qty: 2, unitPrice: c.price || 6 },
    ].filter((x): x is NonNullable<typeof x> => !!x);
    const ticket: KitchenTicket = {
      n: 1,
      at: now,
      by: "Garçom",
      lines: items
        .filter((it) => it.kitchen)
        .map((it) => ({ kind: "add" as const, name: it.name, qty: it.qty, notes: it.notes })),
    };
    const order: Order = {
      id: "exemplo",
      number: settings.nextOrderNumber,
      customerName: "Quarto 12 — Ana",
      items,
      total: items.reduce((s, it) => s + it.qty * it.unitPrice, 0),
      status: "pending",
      createdAt: now,
      updatedAt: now,
      tickets: [ticket],
    };
    return { order, ticket };
  }, [settings.products, settings.nextOrderNumber]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-4 lg:gap-6">
      <Section
        title="Impressora térmica"
        desc="O computador-servidor imprime direto, sem janela de impressão — inclusive o que for lançado nos celulares."
      >
        <PrinterForm />
      </Section>
      <Section title="Prévia">
        <div className="grid grid-cols-2 border border-border rounded-sm mb-3 text-xs uppercase tracking-[0.12em]">
          {(["pedido", "conferencia"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setShow(k)}
              className={`h-9 transition-colors ${show === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {k === "pedido" ? "Pedido" : "Conferência"}
            </button>
          ))}
        </div>
        {show === "conferencia" && (
          <div className="flex justify-end gap-1 mb-2 text-[0.6875rem] uppercase tracking-[0.12em]">
            {(["pt", "en"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`px-2 py-1 border rounded-sm ${lang === l ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}
              >
                {l === "pt" ? "Português" : "English"}
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground mb-3">
          {show === "pedido"
            ? "Vai para a cozinha ao lançar itens marcados como “cozinha”. Sem valores."
            : "Para o hóspede conferir e pagar: valores, total e total com serviço. Ao imprimir, o sistema pergunta: português ou inglês."}
        </p>
        <div className="rounded-sm border bg-white p-3 overflow-x-auto">
          {show === "pedido" ? (
            <TicketPreview order={sample.order} ticket={sample.ticket} settings={settings} />
          ) : (
            <BillPreview order={sample.order} settings={settings} lang={lang} />
          )}
        </div>
      </Section>
    </div>
  );
}

function DevicesTab() {
  const { data: boot } = useBootstrap();
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
      <Section
        title="Conectar celulares"
        desc="Os celulares viram terminais de pedido deste restaurante."
      >
        <ConnectPhones />
      </Section>
      <div className="space-y-4 lg:space-y-6">
        <Section title="Aparelhos conectados agora">
          <ConnectedDevices />
          <div className="mt-4">
            <ThisDevice />
          </div>
        </Section>
        <Section title="PIN de acesso">
          <PinSettings />
        </Section>
      </div>
      <div id="senha-admin" className="lg:col-span-2">
        <Section
          title="Senha do administrador"
          desc="Protege o Dashboard (vendas e gorjetas) e o backup — até no computador do caixa."
        >
          <AdminPasswordSettings />
        </Section>
      </div>
      {boot?.isServer ? (
        <div id="diagnostico" className="lg:col-span-2">
          <Section
            title="Diagnóstico de conexão"
            desc="Celular não abre o sistema? Aqui aparece o motivo e como resolver."
          >
            <ConnectionDoctor />
          </Section>
        </div>
      ) : (
        <p className="lg:col-span-2 text-xs text-muted-foreground">
          Algum celular não conecta? No computador do caixa, abra Configurações → Aparelhos →
          Diagnóstico de conexão.
        </p>
      )}
    </div>
  );
}
