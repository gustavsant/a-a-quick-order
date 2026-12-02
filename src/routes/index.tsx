import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Minus,
  Trash2,
  Printer,
  Save,
  UtensilsCrossed,
  ClipboardPaste,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Wand2,
  X,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ApiError, errorMessage } from "@/lib/api";
import { formatBRL, uid } from "@/lib/format";
import { parseWhatsappText } from "@/lib/parseWhatsapp";
import { useOrder, useOrderActions, useSettings } from "@/lib/queries";
import type { Order, OrderItem, PaymentMethod, Product } from "@/lib/types";
import { PAYMENT_LABELS } from "@/lib/types";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { editar?: string } =>
    typeof s.editar === "string" ? { editar: s.editar } : {},
  component: NovaComanda,
});

const DRAFT_KEY = "qo.draft.v2";

interface Draft {
  id: string;
  customerName: string;
  whatsappText: string;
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
        whatsappText: d.whatsappText ?? "",
        notes: d.notes ?? "",
        items: d.items ?? [],
      };
    }
  } catch {
    /* rascunho inválido */
  }
  return { id: uid(), customerName: "", whatsappText: "", notes: "", items: [] };
}

function NovaComanda() {
  const { editar } = Route.useSearch();
  const settings = useSettings();
  const { create, update, printerReady } = useOrderActions();
  const navigate = useNavigate();
  const editing = useOrder(editar);
  const editOrder = editar ? editing.data : undefined;

  const [draftId, setDraftId] = useState(() => (editar ? "" : loadDraft().id));
  const [customerName, setCustomerName] = useState("");
  const [whatsappText, setWhatsappText] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<OrderItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | undefined>();
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | undefined>();
  const [waOpen, setWaOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const loadedFor = useRef<string | null>(null);
  const waRef = useRef<HTMLTextAreaElement>(null);

  function fillFrom(o: Order) {
    setCustomerName(o.customerName ?? "");
    setWhatsappText(o.whatsappText ?? "");
    setNotes(o.notes ?? "");
    setItems(o.items);
    setPaymentMethod(o.paymentMethod);
    setBaseUpdatedAt(o.updatedAt);
    setWaOpen(!!o.whatsappText);
  }

  // carrega rascunho (nova) ou a comanda (edição)
  useEffect(() => {
    const key = editar ?? "draft";
    if (loadedFor.current === key) return;
    if (editar) {
      if (!editOrder) return;
      fillFrom(editOrder);
    } else {
      const d = loadDraft();
      setDraftId(d.id);
      setCustomerName(d.customerName);
      setWhatsappText(d.whatsappText);
      setNotes(d.notes);
      setItems(d.items);
      setPaymentMethod(undefined);
      setBaseUpdatedAt(undefined);
      setWaOpen(!!d.whatsappText);
    }
    loadedFor.current = key;
  }, [editar, editOrder]);

  // rascunho fica salvo só neste aparelho
  useEffect(() => {
    if (editar || loadedFor.current !== "draft") return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ id: draftId, customerName, whatsappText, notes, items } satisfies Draft),
      );
    } catch {
      /* sem espaço/privado */
    }
  }, [editar, draftId, customerName, whatsappText, notes, items]);

  const total = useMemo(() => items.reduce((s, it) => s + it.qty * it.unitPrice, 0), [items]);

  const groups = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of settings.products) {
      const k = p.category?.trim() || "";
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    // sem categoria vai por último, como "Outros"
    return [...map.entries()].sort(([a], [b]) => (a === "" ? 1 : 0) - (b === "" ? 1 : 0));
  }, [settings.products]);

  function addProduct(product: Product) {
    setItems((prev) => {
      const existing = prev.find((p) => p.productId === product.id && !product.custom);
      if (existing) {
        return prev.map((p) => (p.id === existing.id ? { ...p, qty: p.qty + 1 } : p));
      }
      return [
        ...prev,
        { id: uid(), productId: product.id, name: product.name, qty: 1, unitPrice: product.price },
      ];
    });
  }

  function updateItem(id: string, patch: Partial<OrderItem>) {
    setItems((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((p) => p.id !== id));
  }

  function addParsed(text: string) {
    const parsed = parseWhatsappText(text, settings.products);
    if (parsed.length) {
      setItems((prev) => [...prev, ...parsed]);
      toast.success(`${parsed.length} item(ns) reconhecido(s) no texto`);
    } else {
      toast.info("Texto colado. Nenhum item reconhecido automaticamente.");
    }
  }

  async function pasteFromClipboard() {
    setWaOpen(true);
    // no celular via http://IP a área de transferência não é liberada pelo navegador
    if (!navigator.clipboard?.readText) {
      setTimeout(() => waRef.current?.focus(), 50);
      toast.info("Toque e segure no campo de texto e escolha Colar");
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      setWhatsappText(text);
      addParsed(text);
    } catch {
      setTimeout(() => waRef.current?.focus(), 50);
      toast.info("Toque e segure no campo de texto e escolha Colar");
    }
  }

  function clearDraft() {
    setCustomerName("");
    setWhatsappText("");
    setNotes("");
    setItems([]);
    setPaymentMethod(undefined);
    setDraftId(uid());
  }

  async function save(printAfter: boolean, paid: boolean) {
    if (saving) return;
    if (!items.length) {
      toast.error("Adicione ao menos um item");
      return;
    }
    if (paid && !paymentMethod) {
      toast.error("Escolha a forma de pagamento");
      return;
    }
    setSaving(true);
    try {
      let order: Order;
      if (editar) {
        order = await update(editar, {
          customerName: customerName || null,
          whatsappText: whatsappText || null,
          notes: notes || null,
          items,
          paymentMethod: paymentMethod ?? null,
          ...(paid ? { status: "paid" as const } : {}),
          expectedUpdatedAt: baseUpdatedAt,
          print: printAfter,
        });
        toast.success(`Comanda #${order.number} atualizada`);
      } else {
        order = await create({
          id: draftId,
          customerName: customerName || undefined,
          whatsappText: whatsappText || undefined,
          items,
          notes: notes || undefined,
          paymentMethod,
          paid,
          print: printAfter,
        });
        clearDraft();
        toast.success(`Comanda #${order.number} salva`);
      }
      // sem impressora direta, quem cuida da navegação é a impressão pelo navegador
      if (!(printAfter && !printerReady)) {
        navigate({ to: order.status === "paid" ? "/historico" : "/abertas" });
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const current = (e.data as { current?: Order } | undefined)?.current;
        toast.error("Esta comanda foi alterada em outro aparelho", {
          description: "Recarregue para ver a versão atual antes de salvar.",
          duration: 10000,
          action: current ? { label: "Recarregar", onClick: () => fillFrom(current) } : undefined,
        });
      } else {
        toast.error(errorMessage(e));
      }
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save(false, false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
        e.preventDefault();
        void save(true, false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (editar && editing.isError) {
    return (
      <AppShell title="Editar comanda">
        <div className="p-8 text-center">
          <p className="text-muted-foreground">Comanda não encontrada (pode ter sido excluída).</p>
          <Button className="mt-4" onClick={() => navigate({ to: "/" })}>
            Nova comanda
          </Button>
        </div>
      </AppShell>
    );
  }
  if (editar && !editOrder) {
    return (
      <AppShell title="Editar comanda">
        <div className="p-8 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </AppShell>
    );
  }

  const title = editOrder ? `Comanda #${editOrder.number}` : "Nova Comanda";

  return (
    <AppShell title={title}>
      <div className="p-4 lg:p-8 max-w-7xl mx-auto pb-56 lg:pb-8">
        <header className="mb-4 lg:mb-6 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[2rem] lg:text-5xl font-display leading-tight text-foreground">
              {editOrder ? `Editando #${editOrder.number}` : "Nova Comanda"}
            </h1>
            <p className="text-xs lg:text-sm text-muted-foreground mt-0.5 hidden lg:block">
              Atalhos: Ctrl+S salvar · Ctrl+P imprimir
            </p>
          </div>
          <div className="flex gap-2">
            {editar ? (
              <Button variant="outline" onClick={() => navigate({ to: "/abertas" })}>
                <X className="h-4 w-4 mr-1" /> Cancelar edição
              </Button>
            ) : (
              <Button variant="outline" className="hidden lg:inline-flex" onClick={clearDraft}>
                Limpar
              </Button>
            )}
            <Button
              variant="secondary"
              className="hidden lg:inline-flex"
              onClick={() => save(false, false)}
              disabled={saving}
            >
              <Save className="h-4 w-4 mr-1" /> {editar ? "Salvar" : "Salvar pendente"}
            </Button>
            <Button
              onClick={() => save(true, false)}
              disabled={saving}
              className="hidden lg:inline-flex"
            >
              <Printer className="h-4 w-4 mr-1" /> Salvar e imprimir
            </Button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
          <div className="lg:col-span-2 space-y-4 lg:space-y-6">
            {/* Cliente + WhatsApp */}
            <Card className="border-0 shadow-[var(--shadow-md)]">
              <CardContent className="p-4 space-y-3">
                <div>
                  <Label htmlFor="cn" className="eyebrow">
                    Cliente / mesa
                  </Label>
                  <Input
                    id="cn"
                    placeholder="Nome ou mesa (opcional)"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="h-12 text-base mt-1.5"
                  />
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1 h-11" onClick={pasteFromClipboard}>
                    <ClipboardPaste className="h-4 w-4 mr-2" /> Colar do WhatsApp
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11"
                    onClick={() => setWaOpen((v) => !v)}
                    aria-label="Mostrar texto"
                  >
                    {waOpen ? (
                      <ChevronUp className="h-5 w-5" />
                    ) : (
                      <ChevronDown className="h-5 w-5" />
                    )}
                  </Button>
                </div>
                {waOpen && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <MessageSquare className="h-3.5 w-3.5" /> Texto do pedido (os itens são
                      reconhecidos ao colar)
                    </div>
                    <Textarea
                      ref={waRef}
                      rows={5}
                      placeholder={`Cole aqui.\nEx:\n2x Prato feito\n1x Refrigerante lata`}
                      value={whatsappText}
                      onChange={(e) => setWhatsappText(e.target.value)}
                      onPaste={(e) => {
                        const text = e.clipboardData.getData("text");
                        if (text) setTimeout(() => addParsed(text), 0);
                      }}
                    />
                    {whatsappText.trim() && (
                      <Button variant="ghost" size="sm" onClick={() => addParsed(whatsappText)}>
                        <Wand2 className="h-4 w-4 mr-1" /> Ler itens do texto
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Produtos */}
            <Card className="border-0 shadow-[var(--shadow-md)]">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2.5 font-display text-2xl">
                  <UtensilsCrossed className="h-5 w-5 text-[color:var(--gold)]" /> Cardápio
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {settings.products.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Cadastre os itens em Configurações → Cardápio.
                  </p>
                )}
                {groups.map(([category, products]) => (
                  <div key={category || "_"}>
                    {groups.length > 1 && (
                      <div className="flex items-center gap-3 mb-2.5">
                        <span className="eyebrow">{category || "Outros"}</span>
                        <span className="h-px flex-1 bg-border" />
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {products.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => addProduct(p)}
                          className="group relative flex flex-col justify-between rounded-sm border border-border bg-card px-3.5 py-3 lg:px-4 text-left transition-colors hover:border-primary/50 active:bg-secondary active:border-primary min-h-[84px]"
                        >
                          <div className="pr-6">
                            {p.custom && (
                              <div className="eyebrow !text-[0.5625rem] mb-0.5">Preço livre</div>
                            )}
                            <div className="font-display text-[1.125rem] lg:text-xl leading-[1.15] text-foreground">
                              {p.name}
                            </div>
                          </div>
                          <div className="mt-2 text-[0.8125rem] font-medium tabular-nums tracking-wide text-primary">
                            {p.custom ? "a definir" : formatBRL(p.price)}
                          </div>
                          <Plus className="absolute top-3 right-3 h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Itens */}
            <Card className="border-0 shadow-[var(--shadow-md)]">
              <CardHeader className="pb-3 flex-row items-center justify-between">
                <CardTitle className="font-display text-2xl">Itens</CardTitle>
                <span className="text-xs text-muted-foreground">{items.length} item(ns)</span>
              </CardHeader>
              <CardContent>
                {items.length === 0 ? (
                  <div className="py-8 text-center text-sm text-muted-foreground">
                    Toque nos produtos acima para adicionar
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {items.map((it) => (
                      <li key={it.id} className="p-3 rounded-sm bg-muted/50 border border-border">
                        <div className="flex items-center gap-2 mb-2">
                          <Input
                            className="flex-1 min-w-0 h-10"
                            value={it.name}
                            onChange={(e) => updateItem(it.id, { name: e.target.value })}
                          />
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => removeItem(it.id)}
                            className="h-10 w-10 shrink-0"
                          >
                            <Trash2 className="h-5 w-5 text-destructive" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-10 w-10"
                              onClick={() => updateItem(it.id, { qty: Math.max(1, it.qty - 1) })}
                            >
                              <Minus className="h-4 w-4" />
                            </Button>
                            <span className="w-8 text-center font-semibold text-lg tabular-nums">
                              {it.qty}
                            </span>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-10 w-10"
                              onClick={() => updateItem(it.id, { qty: it.qty + 1 })}
                            >
                              <Plus className="h-4 w-4" />
                            </Button>
                          </div>
                          <div className="flex items-center gap-1 flex-1 min-w-0">
                            <span className="text-xs text-muted-foreground">R$</span>
                            <Input
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              className="h-10 flex-1 min-w-0"
                              value={it.unitPrice}
                              onChange={(e) =>
                                updateItem(it.id, { unitPrice: parseFloat(e.target.value) || 0 })
                              }
                            />
                          </div>
                          <div className="font-medium tabular-nums text-primary text-right whitespace-nowrap">
                            {formatBRL(it.qty * it.unitPrice)}
                          </div>
                        </div>
                        <Input
                          className="mt-2 h-9 text-sm"
                          placeholder="Observação do item (opcional)"
                          value={it.notes ?? ""}
                          onChange={(e) =>
                            updateItem(it.id, { notes: e.target.value || undefined })
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Observações */}
            <Card className="border-0 shadow-[var(--shadow-md)]">
              <CardHeader className="pb-3">
                <CardTitle className="font-display text-2xl">Observações</CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  rows={2}
                  placeholder="Sem cebola, entregar às 19h..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </CardContent>
            </Card>
          </div>

          {/* Coluna direita (desktop) — total + pagamento */}
          <div className="hidden lg:block space-y-6">
            <Card
              className="border-0 overflow-hidden sticky top-4"
              style={{ background: "var(--gradient-hero)" }}
            >
              <CardContent className="p-7 text-white">
                <div className="eyebrow !text-[color:var(--gold)]">Total</div>
                <div className="font-display text-6xl mt-2 tabular-nums">{formatBRL(total)}</div>
                <span className="rule-gold mt-5" />
                <div className="mt-5">
                  <Label className="eyebrow !text-white/60">Pagamento</Label>
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
                      <button
                        key={m}
                        onClick={() => setPaymentMethod(paymentMethod === m ? undefined : m)}
                        className={`py-2 rounded-sm border text-xs uppercase tracking-[0.1em] transition ${
                          paymentMethod === m
                            ? "border-[color:var(--gold)] text-[color:var(--gold)] bg-white/5"
                            : "border-white/15 text-white/75 hover:border-white/35 hover:text-white"
                        }`}
                      >
                        {PAYMENT_LABELS[m]}
                      </button>
                    ))}
                  </div>
                  <Button
                    onClick={() => save(true, true)}
                    disabled={saving}
                    variant="secondary"
                    className="w-full mt-4 h-11 bg-gold text-sidebar hover:bg-gold/90"
                  >
                    <Printer className="h-4 w-4 mr-1" /> Pagar e imprimir
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Barra fixa — celular */}
      <div className="no-print lg:hidden fixed left-0 right-0 z-30 pb-[calc(64px+env(safe-area-inset-bottom))] bottom-0 pointer-events-none">
        <div
          className="pointer-events-auto px-4 pt-3 pb-3 text-white border-t border-white/10"
          style={{ background: "var(--gradient-hero)" }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="eyebrow !text-[0.625rem] !text-[color:var(--gold)] leading-none">
                Total
              </div>
              <div className="font-display text-3xl leading-tight mt-0.5 tabular-nums">
                {formatBRL(total)}
              </div>
            </div>
            {!editar && items.length > 0 && (
              <button
                onClick={clearDraft}
                className="text-[0.6875rem] uppercase tracking-[0.12em] text-white/60 hover:text-white"
              >
                Limpar
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2.5">
            <Button
              onClick={() => save(false, false)}
              disabled={saving}
              variant="secondary"
              className="bg-transparent text-white border border-white/20 hover:bg-white/10 h-11"
            >
              <Save className="h-4 w-4 mr-1" /> Salvar
            </Button>
            <Button
              onClick={() => save(true, false)}
              disabled={saving}
              variant="secondary"
              className="bg-gold text-sidebar hover:bg-gold/90 h-11"
            >
              <Printer className="h-4 w-4 mr-1" /> {printerReady ? "Salvar e imprimir" : "Imprimir"}
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
