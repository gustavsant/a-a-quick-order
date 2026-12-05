import { useState } from "react";
import { ChefHat, Loader2, Minus, Plus, Scale, Send, UtensilsCrossed, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBRL, formatKg, uid } from "@/lib/format";
import type { OrderItem, Product } from "@/lib/types";
import { ItemDialog, MenuPicker, type ItemDraft } from "./MenuPicker";

type Editing = { kind: "new"; product: Product } | { kind: "cart"; item: OrderItem } | null;

/**
 * Montagem de um pedido: cardápio + itens escolhidos + confirmação.
 * Usado ao abrir uma comanda e ao lançar mais itens numa comanda aberta.
 */
export function Composer({
  products,
  items,
  onItemsChange,
  header,
  cartTitle,
  confirmLabel,
  confirmShort,
  onConfirm,
  onCancel,
  saving,
  allowEmpty,
}: {
  products: Product[];
  items: OrderItem[];
  onItemsChange: (items: OrderItem[]) => void;
  header?: React.ReactNode;
  cartTitle: string;
  confirmLabel: string;
  /** rótulo curto para a barra do celular */
  confirmShort: string;
  onConfirm: () => void;
  onCancel?: () => void;
  saving: boolean;
  /** pode confirmar sem itens (abrir comanda vazia) */
  allowEmpty?: boolean;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const total = items.reduce((s, it) => s + it.qty * it.unitPrice, 0);
  const kitchenCount = items.filter((it) => it.kitchen).reduce((n, it) => n + it.qty, 0);
  const count = items.reduce((n, it) => n + it.qty, 0);
  const canConfirm = !saving && (allowEmpty || items.length > 0);

  function add(p: Product, d: ItemDraft) {
    // pesado: cada prato é um item, com o seu peso
    if (d.weightKg) {
      onItemsChange([
        ...items,
        {
          id: uid(),
          productId: p.id,
          name: p.name,
          qty: 1,
          unitPrice: d.unitPrice,
          weightKg: d.weightKg,
          pricePerKg: p.price,
          notes: d.notes,
          ...(p.kitchen ? { kitchen: true } : {}),
        },
      ]);
      return;
    }
    const same = items.find(
      (it) =>
        it.productId === p.id &&
        !it.weightKg &&
        (it.notes ?? "") === (d.notes ?? "") &&
        it.unitPrice === d.unitPrice,
    );
    if (same) {
      onItemsChange(items.map((it) => (it === same ? { ...it, qty: it.qty + d.qty } : it)));
    } else {
      onItemsChange([
        ...items,
        {
          id: uid(),
          productId: p.id,
          name: p.name,
          qty: d.qty,
          unitPrice: d.unitPrice,
          notes: d.notes,
          ...(p.kitchen ? { kitchen: true } : {}),
        },
      ]);
    }
  }

  function pick(p: Product) {
    // item da cozinha abre a observação; preço livre pede o valor; por kg pede o peso
    if (p.kitchen || p.custom || p.byWeight) setEditing({ kind: "new", product: p });
    else add(p, { qty: 1, unitPrice: p.price });
  }

  const setQty = (id: string, qty: number) =>
    onItemsChange(
      qty < 1
        ? items.filter((it) => it.id !== id)
        : items.map((it) => (it.id === id ? { ...it, qty } : it)),
    );

  const confirmText = kitchenCount > 0 ? `${confirmLabel} e enviar à cozinha` : confirmLabel;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6 items-start">
        {header && <div className="lg:col-span-2">{header}</div>}

        {/* Itens escolhidos (no celular aparece antes do cardápio) */}
        <Card className="border-0 shadow-[var(--shadow-md)] lg:col-start-3 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-4">
          <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
            <CardTitle>{cartTitle}</CardTitle>
            <span className="eyebrow">
              {count} {count === 1 ? "item" : "itens"}
            </span>
          </CardHeader>
          <CardContent className="space-y-3">
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground py-2">
                Toque nos itens do cardápio para adicionar.
              </p>
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {items.map((it) => (
                  <li key={it.id} className="py-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      className="flex-1 min-w-0 text-left"
                      onClick={() => setEditing({ kind: "cart", item: it })}
                    >
                      <div className="flex items-center gap-1.5 font-medium leading-tight">
                        {it.kitchen && (
                          <ChefHat className="h-3.5 w-3.5 shrink-0 text-[color:var(--gold)]" />
                        )}
                        <span className="truncate">{it.name}</span>
                      </div>
                      {it.notes && (
                        <div className="text-xs text-muted-foreground italic truncate">
                          {it.notes}
                        </div>
                      )}
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {it.weightKg ? (
                          <span className="inline-flex items-center gap-1">
                            <Scale className="h-3 w-3" /> {formatKg(it.weightKg)} ·{" "}
                            {formatBRL(it.unitPrice)}
                          </span>
                        ) : (
                          formatBRL(it.qty * it.unitPrice)
                        )}
                      </div>
                    </button>
                    {it.weightKg ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="h-9 w-9 shrink-0"
                        onClick={() => setQty(it.id, 0)}
                        aria-label={`Tirar ${it.name} ${formatKg(it.weightKg)}`}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    ) : (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="h-9 w-9"
                          onClick={() => setQty(it.id, it.qty - 1)}
                          aria-label={`Menos ${it.name}`}
                        >
                          {it.qty === 1 ? <X className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
                        </Button>
                        <span className="w-8 text-center font-semibold tabular-nums">{it.qty}</span>
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="h-9 w-9"
                          onClick={() => setQty(it.id, it.qty + 1)}
                          aria-label={`Mais ${it.name}`}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {kitchenCount > 0 && (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <ChefHat className="h-3.5 w-3.5 text-[color:var(--gold)]" />
                {kitchenCount} {kitchenCount === 1 ? "item vai" : "itens vão"} para a cozinha ao
                confirmar.
              </p>
            )}
            <div className="hidden lg:block space-y-2 pt-1">
              <div className="flex items-baseline justify-between">
                <span className="eyebrow">Total do pedido</span>
                <span className="font-display text-3xl tabular-nums">{formatBRL(total)}</span>
              </div>
              <Button className="w-full h-11" onClick={onConfirm} disabled={!canConfirm}>
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {confirmText}
              </Button>
              {onCancel && (
                <Button variant="ghost" className="w-full" onClick={onCancel} disabled={saving}>
                  Cancelar
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-[var(--shadow-md)] lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2.5">
              <UtensilsCrossed className="h-5 w-5 text-[color:var(--gold)]" /> Cardápio
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MenuPicker products={products} onPick={pick} />
          </CardContent>
        </Card>
      </div>

      {/* Barra fixa — celular */}
      <div className="no-print lg:hidden fixed left-0 right-0 z-30 pb-[calc(64px+env(safe-area-inset-bottom))] bottom-0 pointer-events-none">
        <div
          className="pointer-events-auto px-4 pt-3 pb-3 text-white border-t border-white/10 flex items-center gap-3"
          style={{ background: "var(--gradient-hero)" }}
        >
          <div className="min-w-0">
            <div className="eyebrow !text-[0.625rem] !text-[color:var(--gold)] leading-none">
              {count} {count === 1 ? "item" : "itens"}
            </div>
            <div className="font-display text-2xl leading-tight mt-0.5 tabular-nums">
              {formatBRL(total)}
            </div>
          </div>
          <div className="flex-1" />
          {onCancel && (
            <Button
              variant="ghost"
              className="h-11 px-3 text-white/70 hover:text-white hover:bg-white/10"
              onClick={onCancel}
              disabled={saving}
            >
              Cancelar
            </Button>
          )}
          <Button
            className="h-11 bg-gold text-sidebar hover:bg-gold/90"
            onClick={onConfirm}
            disabled={!canConfirm}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {kitchenCount > 0 ? "Enviar pedido" : confirmShort}
          </Button>
        </div>
      </div>

      <ItemDialog
        open={!!editing}
        mode={editing?.kind === "cart" ? "edit" : "add"}
        name={editing?.kind === "new" ? editing.product.name : (editing?.item.name ?? "")}
        kitchen={editing?.kind === "new" ? editing.product.kitchen : editing?.item.kitchen}
        askPrice={
          editing?.kind === "new"
            ? !!editing.product.custom
            : !!products.find((p) => p.id === editing?.item.productId)?.custom
        }
        pricePerKg={
          editing?.kind === "new"
            ? editing.product.byWeight
              ? editing.product.price
              : undefined
            : editing?.item.weightKg
              ? (editing.item.pricePerKg ?? 0)
              : undefined
        }
        initial={
          editing?.kind === "cart"
            ? {
                qty: editing.item.qty,
                notes: editing.item.notes,
                unitPrice: editing.item.unitPrice,
                weightKg: editing.item.weightKg,
              }
            : { qty: 1, unitPrice: editing?.kind === "new" ? editing.product.price : 0 }
        }
        onClose={() => setEditing(null)}
        onSave={(d) => {
          if (editing?.kind === "new") add(editing.product, d);
          else if (editing?.kind === "cart")
            onItemsChange(items.map((it) => (it.id === editing.item.id ? { ...it, ...d } : it)));
          setEditing(null);
        }}
        onRemove={
          editing?.kind === "cart"
            ? () => {
                onItemsChange(items.filter((it) => it.id !== editing.item.id));
                setEditing(null);
              }
            : undefined
        }
      />
    </>
  );
}
