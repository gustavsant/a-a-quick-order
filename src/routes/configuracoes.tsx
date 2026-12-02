import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Save, Store, UtensilsCrossed, Printer, Smartphone, DatabaseBackup } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Receipt } from "@/components/Receipt";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BackupPanel } from "@/components/settings/BackupPanel";
import { HuePicker, LogoPicker } from "@/components/settings/BrandingPickers";
import {
  ConnectedDevices,
  ConnectPhones,
  PinSettings,
  ThisDevice,
} from "@/components/settings/DevicesPanel";
import { PrinterForm } from "@/components/settings/PrinterForm";
import { ProductsEditor } from "@/components/settings/ProductsEditor";
import { errorMessage } from "@/lib/api";
import { useSaveSettings, useSettings } from "@/lib/queries";
import type { Order, Product } from "@/lib/types";

const TABS = [
  { value: "loja", label: "Restaurante", icon: Store },
  { value: "produtos", label: "Cardápio", icon: UtensilsCrossed },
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
          <TabsList className="w-full h-auto grid grid-cols-5 mb-4">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <TabsTrigger
                  key={t.value}
                  value={t.value}
                  className="flex-col sm:flex-row gap-1.5 py-2.5 text-[11px] sm:text-xs sm:uppercase sm:tracking-[0.12em]"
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
          <TabsContent value="impressora">
            <PrinterTab />
          </TabsContent>
          <TabsContent value="aparelhos">
            <DevicesTab />
          </TabsContent>
          <TabsContent value="backup">
            <Section
              title="Backup e outra instalação"
              desc="Leve o restaurante para outro computador ou guarde uma cópia de segurança."
            >
              <BackupPanel />
            </Section>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}

function Section({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="border-0 shadow-[var(--shadow-md)]">
      <CardHeader>
        <CardTitle className="font-display">{title}</CardTitle>
        {desc && <CardDescription>{desc}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function StoreTab() {
  const settings = useSettings();
  const save = useSaveSettings();
  const [storeName, setStoreName] = useState(settings.storeName);
  const [footerText, setFooterText] = useState(settings.footerText);
  const [nextNumber, setNextNumber] = useState<number | null>(null); // null = não mexeu
  const dirty =
    storeName !== settings.storeName || footerText !== settings.footerText || nextNumber !== null;

  useEffect(() => {
    if (!dirty) {
      setStoreName(settings.storeName);
      setFooterText(settings.footerText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.storeName, settings.footerText]);

  async function submit() {
    if (!storeName.trim()) return toast.error("O nome do restaurante não pode ficar vazio");
    if (nextNumber !== null && nextNumber < settings.nextOrderNumber) {
      if (!confirm("Voltar a numeração pode gerar comandas com número repetido. Continuar?"))
        return;
    }
    try {
      await save({
        storeName: storeName.trim(),
        footerText,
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
    const clean = products.filter((p) => p.name.trim()).map((p) => ({ ...p, name: p.name.trim() }));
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
      desc="Viram botões rápidos na tela de nova comanda. Categorias agrupam os botões."
    >
      <ProductsEditor value={products} onChange={setProducts} />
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
  const sample = useMemo<Order>(() => {
    const now = new Date().toISOString();
    const [a, b] = settings.products;
    const items = [a, b].filter(Boolean).map((p, i) => ({
      id: String(i),
      name: p.name,
      qty: i === 0 ? 2 : 1,
      unitPrice: p.price || 10,
    }));
    return {
      id: "exemplo",
      number: settings.nextOrderNumber,
      customerName: "Cliente Exemplo",
      items,
      notes: "Sem cebola",
      total: items.reduce((s, it) => s + it.qty * it.unitPrice, 0),
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
  }, [settings.products, settings.nextOrderNumber]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-4 lg:gap-6">
      <Section
        title="Impressora térmica"
        desc="O computador-servidor imprime direto, sem janela de impressão — inclusive pedidos feitos nos celulares."
      >
        <PrinterForm />
      </Section>
      <Section title="Prévia do recibo">
        <div className="rounded-xl border bg-white p-3 overflow-x-auto">
          <Receipt order={sample} settings={settings} />
        </div>
      </Section>
    </div>
  );
}

function DevicesTab() {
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
    </div>
  );
}
