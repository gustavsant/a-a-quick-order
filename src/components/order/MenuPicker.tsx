import { useEffect, useMemo, useState } from "react";
import { ChefHat, Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatBRL } from "@/lib/format";
import type { Product } from "@/lib/types";

/** Botões do cardápio, agrupados por categoria. */
export function MenuPicker({
  products,
  onPick,
}: {
  products: Product[];
  onPick: (p: Product) => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of products) {
      const k = p.category?.trim() || "";
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    // sem categoria vai por último, como "Outros"
    return [...map.entries()].sort(([a], [b]) => (a === "" ? 1 : 0) - (b === "" ? 1 : 0));
  }, [products]);

  if (!products.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Cadastre os itens em Configurações → Cardápio.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map(([category, list]) => (
        <div key={category || "_"}>
          {groups.length > 1 && (
            <div className="flex items-center gap-3 mb-2.5">
              <span className="eyebrow">{category || "Outros"}</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {list.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onPick(p)}
                className="group relative flex flex-col justify-between rounded-sm border border-border bg-card px-3.5 py-3 lg:px-4 text-left transition-colors hover:border-primary/50 active:bg-secondary active:border-primary min-h-[84px]"
              >
                <div className="pr-6">
                  {p.custom && <div className="eyebrow !text-[0.5625rem] mb-0.5">Preço livre</div>}
                  <div className="font-display text-[1.125rem] lg:text-xl leading-[1.15] text-foreground">
                    {p.name}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.8125rem] font-medium tabular-nums tracking-wide text-primary">
                  {p.custom ? "a definir" : formatBRL(p.price)}
                  {p.kitchen && (
                    <span
                      className="inline-flex items-center gap-1 text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground"
                      title="Vai para a cozinha"
                    >
                      <ChefHat className="h-3.5 w-3.5" /> cozinha
                    </span>
                  )}
                </div>
                <Plus className="absolute top-3 right-3 h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export interface ItemDraft {
  qty: number;
  notes?: string;
  unitPrice: number;
}

/**
 * Quantidade, observação e preço de um item. Abre ao escolher um item da
 * cozinha (para o garçom anotar "sem sal", "ponto da carne"...) ou de preço
 * livre, e ao editar um item já lançado.
 */
export function ItemDialog({
  open,
  name,
  kitchen,
  initial,
  askPrice,
  mode,
  busy,
  onClose,
  onSave,
  onRemove,
}: {
  open: boolean;
  name: string;
  kitchen?: boolean;
  initial: ItemDraft;
  askPrice: boolean;
  mode: "add" | "edit";
  busy?: boolean;
  onClose: () => void;
  onSave: (d: ItemDraft) => void;
  onRemove?: () => void;
}) {
  const [qty, setQty] = useState(initial.qty);
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [price, setPrice] = useState(initial.unitPrice ? String(initial.unitPrice) : "");

  useEffect(() => {
    if (!open) return;
    setQty(initial.qty);
    setNotes(initial.notes ?? "");
    setPrice(initial.unitPrice ? String(initial.unitPrice) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const unitPrice = askPrice ? parseFloat(price.replace(",", ".")) || 0 : initial.unitPrice;

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (qty < 1) return;
    onSave({ qty, notes: notes.trim() || undefined, unitPrice });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle className="font-display text-3xl font-semibold leading-tight">
              {name}
            </DialogTitle>
            <DialogDescription className="flex items-center gap-1.5">
              {kitchen ? (
                <>
                  <ChefHat className="h-4 w-4" />
                  {mode === "add"
                    ? "Vai para a cozinha quando o pedido for confirmado."
                    : "Mudanças vão para a cozinha ao salvar."}
                </>
              ) : (
                formatBRL(unitPrice) + " cada"
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between gap-3">
            <Label className="eyebrow">Quantidade</Label>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-11 w-11"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Menos"
              >
                <Minus className="h-4 w-4" />
              </Button>
              <span className="w-12 text-center font-display text-3xl tabular-nums">{qty}</span>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-11 w-11"
                onClick={() => setQty((q) => q + 1)}
                aria-label="Mais"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {askPrice && (
            <div>
              <Label htmlFor="item-price" className="eyebrow">
                Preço unitário (R$)
              </Label>
              <Input
                id="item-price"
                inputMode="decimal"
                className="h-12 text-lg mt-1.5"
                value={price}
                autoFocus={mode === "add" && !kitchen}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0,00"
              />
            </div>
          )}

          <div>
            <Label htmlFor="item-notes" className="eyebrow">
              Observação {kitchen ? "para a cozinha" : ""}
            </Label>
            <Input
              id="item-notes"
              className="h-12 text-base mt-1.5"
              value={notes}
              autoFocus={mode === "add" && !!kitchen}
              maxLength={200}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={kitchen ? "Ex: sem sal, bem passado, sem cebola" : "Opcional"}
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-2 flex-col-reverse sm:flex-row">
            {onRemove && (
              <Button
                type="button"
                variant="outline"
                className="h-11 text-destructive border-destructive/40 hover:text-destructive sm:mr-auto"
                onClick={onRemove}
                disabled={busy}
              >
                <Trash2 className="h-4 w-4 mr-1" /> Cancelar item
              </Button>
            )}
            <Button type="submit" className="h-11" disabled={busy || (askPrice && unitPrice <= 0)}>
              {mode === "add" ? "Adicionar" : "Salvar"} · {formatBRL(qty * unitPrice)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
