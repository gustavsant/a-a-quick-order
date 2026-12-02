import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Composer } from "@/components/order/Composer";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/api";
import { uid } from "@/lib/format";
import { useOrderActions, useSettings } from "@/lib/queries";
import type { OrderItem } from "@/lib/types";

export const Route = createFileRoute("/")({
  component: NovaComanda,
});

const DRAFT_KEY = "qo.draft.v3";

interface Draft {
  id: string;
  customerName: string;
  notes: string;
  items: OrderItem[];
}

function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const d = JSON.parse(raw) as Partial<Draft>;
      return {
        id: d.id || uid(),
        customerName: d.customerName ?? "",
        notes: d.notes ?? "",
        items: d.items ?? [],
      };
    }
  } catch {
    /* rascunho inválido */
  }
  return { id: uid(), customerName: "", notes: "", items: [] };
}

/**
 * Abre uma comanda (a conta do hóspede/cliente). Os itens iniciais são
 * opcionais: depois é só lançar mais pela página da comanda. Não se paga aqui.
 */
function NovaComanda() {
  const settings = useSettings();
  const { open } = useOrderActions();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [saving, setSaving] = useState(false);

  // rascunho fica salvo só neste aparelho
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* sem espaço/privado */
    }
  }, [draft]);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  async function submit() {
    if (saving) return;
    if (!draft.customerName.trim()) {
      toast.error("Informe o hóspede, quarto ou mesa");
      document.getElementById("cn")?.focus();
      return;
    }
    setSaving(true);
    try {
      const { order, navigated } = await open({
        id: draft.id,
        customerName: draft.customerName,
        notes: draft.notes || undefined,
        items: draft.items,
      });
      setDraft({ id: uid(), customerName: "", notes: "", items: [] });
      toast.success(`Comanda #${order.number} aberta`, { description: order.customerName });
      // sem impressora direta, a tela de impressão do pedido já foi aberta
      if (!navigated) navigate({ to: "/comanda/$id", params: { id: order.id }, replace: true });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title="Nova Comanda">
      <div className="p-4 lg:p-8 max-w-7xl mx-auto pb-40 lg:pb-8">
        <header className="mb-4 lg:mb-6">
          <h1 className="text-[2rem] lg:text-5xl font-display leading-tight">Nova Comanda</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Abra a conta do hóspede. Os itens podem ser lançados agora ou depois.
          </p>
        </header>

        <Composer
          products={settings.products}
          items={draft.items}
          onItemsChange={(items) => set({ items })}
          cartTitle="Primeiro pedido"
          confirmLabel="Abrir comanda"
          confirmShort="Abrir comanda"
          onConfirm={submit}
          saving={saving}
          allowEmpty
          header={
            <Card className="border-0 shadow-[var(--shadow-md)]">
              <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-[1fr_1fr] gap-3">
                <div>
                  <Label htmlFor="cn" className="eyebrow">
                    Hóspede / quarto / mesa
                  </Label>
                  <Input
                    id="cn"
                    placeholder="Ex: Quarto 12 — Ana Souza"
                    value={draft.customerName}
                    onChange={(e) => set({ customerName: e.target.value })}
                    className="h-12 text-base mt-1.5"
                    maxLength={200}
                  />
                </div>
                <div>
                  <Label htmlFor="notes" className="eyebrow">
                    Observação da comanda
                  </Label>
                  <Input
                    id="notes"
                    placeholder="Opcional (ex: paga no check-out)"
                    value={draft.notes}
                    onChange={(e) => set({ notes: e.target.value })}
                    className="h-12 text-base mt-1.5"
                    maxLength={2000}
                  />
                </div>
              </CardContent>
            </Card>
          }
        />
      </div>
    </AppShell>
  );
}
