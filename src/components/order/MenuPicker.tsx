import { useEffect, useMemo, useRef, useState } from "react";
import { ChefHat, Minus, Plus, Scale, Search, Trash2, X } from "lucide-react";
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
import { formatBRL, formatKg, normalizeText, parseWeight, weighedPrice } from "@/lib/format";
import type { Product } from "@/lib/types";

/** Busca do cardápio: todas as palavras, sem acento, no nome, nome em inglês ou categoria. */
function matcher(q: string) {
  const terms = normalizeText(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return undefined;
  return (p: Product) => {
    const hay = normalizeText([p.name, p.nameEn, p.category].filter(Boolean).join(" "));
    return terms.every((t) => hay.includes(t));
  };
}

/** Botões do cardápio, agrupados por categoria, com busca por texto. */
export function MenuPicker({
  products,
  onPick,
}: {
  products: Product[];
  onPick: (p: Product) => void;
}) {
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const match = useMemo(() => matcher(q), [q]);
  const shown = useMemo(() => (match ? products.filter(match) : products), [products, match]);

  const groups = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of shown) {
      const k = p.category?.trim() || "";
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    // sem categoria vai por último, como "Outros"
    return [...map.entries()].sort(([a], [b]) => (a === "" ? 1 : 0) - (b === "" ? 1 : 0));
  }, [shown]);
  // com busca, o Enter adiciona o primeiro resultado (destacado)
  const first = match ? groups[0]?.[1][0] : undefined;

  if (!products.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Cadastre os itens em Configurações → Cardápio.
      </p>
    );
  }

  const clear = () => {
    setQ("");
    inputRef.current?.focus();
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (first) {
                  onPick(first);
                  setQ("");
                }
              } else if (e.key === "Escape" && q) {
                e.preventDefault();
                e.stopPropagation();
                setQ("");
              }
            }}
            placeholder="Buscar no cardápio..."
            aria-label="Buscar no cardápio"
            className="h-12 pl-9 pr-11 text-base"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
          {q && (
            <button
              type="button"
              onClick={clear}
              className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 flex items-center justify-center text-muted-foreground hover:text-foreground"
              aria-label="Limpar busca"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {match && shown.length > 0 && (
          <p className="text-xs text-muted-foreground mt-1.5">
            {shown.length} {shown.length === 1 ? "item encontrado" : "itens encontrados"}
            <span className="hidden lg:inline"> · Enter adiciona o primeiro</span>
          </p>
        )}
      </div>

      {match && shown.length === 0 && (
        <div className="py-6 text-center space-y-2">
          <p className="text-sm text-muted-foreground">Nenhum item com “{q.trim()}”.</p>
          <Button type="button" variant="outline" size="sm" onClick={clear}>
            Limpar busca
          </Button>
        </div>
      )}

      {groups.map(([category, list]) => (
        <div key={category || "_"}>
          {(groups.length > 1 || (match && category)) && (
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
                className={`group relative flex flex-col justify-between rounded-sm border bg-card px-3.5 py-3 lg:px-4 text-left transition-colors hover:border-primary/50 active:bg-secondary active:border-primary min-h-[84px] ${
                  p === first ? "border-primary ring-1 ring-primary/40" : "border-border"
                }`}
              >
                <div className="pr-6">
                  {p.custom && <div className="eyebrow !text-[0.5625rem] mb-0.5">Preço livre</div>}
                  {p.byWeight && <div className="eyebrow !text-[0.5625rem] mb-0.5">Por kg</div>}
                  <div className="font-display text-[1.125rem] lg:text-xl leading-[1.15] text-foreground">
                    {p.name}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.8125rem] font-medium tabular-nums tracking-wide text-primary">
                  {p.custom ? "a definir" : formatBRL(p.price) + (p.byWeight ? "/kg" : "")}
                  {p.kitchen && (
                    <span
                      className="inline-flex items-center gap-1 text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground"
                      title="Vai para a cozinha"
                    >
                      <ChefHat className="h-3.5 w-3.5" /> cozinha
                    </span>
                  )}
                </div>
                {p.byWeight ? (
                  <Scale className="absolute top-3 right-3 h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
                ) : (
                  <Plus className="absolute top-3 right-3 h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
                )}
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
  /** item pesado: peso em kg (qty fica 1 e unitPrice = peso × preço do kg) */
  weightKg?: number;
}

/** "0,452" para mostrar um peso já lançado no campo de edição. */
const weightText = (kg?: number) =>
  kg ? kg.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : "";

/**
 * Quantidade, observação e preço de um item. Abre ao escolher um item da
 * cozinha (para o garçom anotar "sem sal", "ponto da carne"...), de preço
 * livre ou vendido por kg (pede o peso), e ao editar um item já lançado.
 */
export function ItemDialog({
  open,
  name,
  kitchen,
  initial,
  askPrice,
  pricePerKg,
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
  /** vendido por kg: pede o peso no lugar da quantidade */
  pricePerKg?: number;
  mode: "add" | "edit";
  busy?: boolean;
  onClose: () => void;
  onSave: (d: ItemDraft) => void;
  onRemove?: () => void;
}) {
  const [qty, setQty] = useState(initial.qty);
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [price, setPrice] = useState(initial.unitPrice ? String(initial.unitPrice) : "");
  const [weight, setWeight] = useState(weightText(initial.weightKg));

  useEffect(() => {
    if (!open) return;
    setQty(initial.qty);
    setNotes(initial.notes ?? "");
    setPrice(initial.unitPrice ? String(initial.unitPrice) : "");
    setWeight(weightText(initial.weightKg));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const byWeight = pricePerKg !== undefined;
  const kg = byWeight ? parseWeight(weight) : NaN;
  const weightOk = Number.isFinite(kg);
  const unitPrice = byWeight
    ? weightOk
      ? weighedPrice(kg, pricePerKg)
      : 0
    : askPrice
      ? parseFloat(price.replace(",", ".")) || 0
      : initial.unitPrice;
  const invalid = byWeight ? !weightOk : askPrice && unitPrice <= 0;

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (qty < 1 || invalid) return;
    onSave({
      qty: byWeight ? 1 : qty,
      notes: notes.trim() || undefined,
      unitPrice,
      ...(byWeight ? { weightKg: kg } : {}),
    });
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
              ) : byWeight ? (
                <>
                  <Scale className="h-4 w-4" /> {formatBRL(pricePerKg)} o kg
                </>
              ) : (
                formatBRL(unitPrice) + " cada"
              )}
            </DialogDescription>
          </DialogHeader>

          {byWeight && (
            <div>
              <Label htmlFor="item-weight" className="eyebrow">
                Peso do prato
              </Label>
              <div className="relative mt-1.5">
                <Input
                  id="item-weight"
                  inputMode="decimal"
                  autoComplete="off"
                  className="h-14 text-2xl font-display tabular-nums pr-14"
                  value={weight}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="452"
                  aria-describedby="item-weight-hint"
                />
                <Scale className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
              </div>
              <p id="item-weight-hint" className="text-xs mt-1.5 min-h-[2.5em]">
                {weightOk ? (
                  <span className="text-foreground">
                    <strong className="tabular-nums">{formatKg(kg)}</strong> ×{" "}
                    {formatBRL(pricePerKg)} ={" "}
                    <strong className="tabular-nums">{formatBRL(unitPrice)}</strong>
                    {kg < 0.05 && (
                      <span className="block text-destructive">
                        Confira: menos de 50 g. Para kg use vírgula (0,452).
                      </span>
                    )}
                  </span>
                ) : weight.trim() ? (
                  <span className="text-destructive">
                    Peso inválido. Digite em gramas (452) ou em kg com vírgula (0,452).
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    Em gramas (452) ou em kg com vírgula, como na balança (0,452).
                  </span>
                )}
              </p>
            </div>
          )}

          <div className={`${byWeight ? "hidden" : "flex"} items-center justify-between gap-3`}>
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
              autoFocus={mode === "add" && !!kitchen && !byWeight}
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
            <Button type="submit" className="h-11" disabled={busy || invalid}>
              {mode === "add" ? "Adicionar" : "Salvar"} ·{" "}
              {formatBRL((byWeight ? 1 : qty) * unitPrice)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
