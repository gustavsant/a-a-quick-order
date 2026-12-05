import { ArrowDown, ArrowUp, ChefHat, Plus, Scale, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { uid } from "@/lib/format";
import type { Product } from "@/lib/types";

/** Editor da lista de produtos (controlado: quem usa decide quando salvar). */
export function ProductsEditor({
  value,
  onChange,
}: {
  value: Product[];
  onChange: (p: Product[]) => void;
}) {
  const update = (id: string, patch: Partial<Product>) =>
    onChange(value.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const categories = [...new Set(value.map((p) => p.category?.trim()).filter(Boolean))] as string[];

  return (
    <div className="space-y-2">
      {value.length === 0 && (
        <div className="text-sm text-muted-foreground text-center py-6 border border-dashed rounded-xl">
          Nenhum produto cadastrado ainda.
        </div>
      )}
      {value.map((p, i) => (
        <div key={p.id} className="p-3 rounded-xl border bg-muted/30 space-y-2">
          <div className="flex items-center gap-2">
            <Input
              className="flex-1 h-10"
              placeholder="Nome do produto"
              value={p.name}
              onChange={(e) => update(p.id, { name: e.target.value })}
            />
            <div className="flex">
              <Button
                size="icon"
                variant="ghost"
                className="h-10 w-8"
                onClick={() => move(i, -1)}
                disabled={i === 0}
                aria-label="Subir"
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-10 w-8"
                onClick={() => move(i, 1)}
                disabled={i === value.length - 1}
                aria-label="Descer"
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => onChange(value.filter((x) => x.id !== p.id))}
                className="h-10 w-10"
                aria-label="Remover"
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-[8rem_1fr_1fr] items-center gap-2">
            <div className="flex items-center gap-1">
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                {p.byWeight ? "R$/kg" : "R$"}
              </span>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                className="h-10"
                value={p.price}
                disabled={p.custom}
                aria-label={p.byWeight ? `Preço do kg de ${p.name || "produto"}` : undefined}
                onChange={(e) => update(p.id, { price: parseFloat(e.target.value) || 0 })}
              />
            </div>
            <Input
              className="h-10"
              placeholder="Categoria"
              list="product-categories"
              value={p.category ?? ""}
              onChange={(e) => update(p.id, { category: e.target.value || undefined })}
            />
            <Input
              className="h-10 col-span-2 sm:col-span-1"
              placeholder="Nome em inglês (opcional)"
              aria-label={`${p.name || "Produto"} em inglês`}
              value={p.nameEn ?? ""}
              onChange={(e) => update(p.id, { nameEn: e.target.value || undefined })}
              maxLength={120}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5">
            <label
              className="flex items-center gap-2 text-xs whitespace-nowrap"
              title="Imprime um pedido para a cozinha quando for lançado e pede observação"
            >
              <Switch
                checked={!!p.kitchen}
                onCheckedChange={(v) => update(p.id, { kitchen: v || undefined })}
                aria-label={`${p.name || "Produto"} vai para a cozinha`}
              />
              <ChefHat className="h-3.5 w-3.5 text-[color:var(--gold)]" /> Para cozinha
            </label>
            <label
              className="flex items-center gap-2 text-xs whitespace-nowrap"
              title="Preço definido na hora do pedido"
            >
              <Switch
                checked={!!p.custom}
                onCheckedChange={(v) =>
                  update(p.id, {
                    custom: v,
                    price: v ? 0 : p.price,
                    ...(v ? { byWeight: undefined } : {}),
                  })
                }
              />
              Preço livre
            </label>
            <label
              className="flex items-center gap-2 text-xs whitespace-nowrap"
              title="Self service: o preço é do kg e o peso é pedido ao lançar"
            >
              <Switch
                checked={!!p.byWeight}
                onCheckedChange={(v) =>
                  update(p.id, { byWeight: v || undefined, ...(v ? { custom: false } : {}) })
                }
                aria-label={`${p.name || "Produto"} vendido por kg`}
              />
              <Scale className="h-3.5 w-3.5 text-[color:var(--gold)]" /> Vendido por kg
            </label>
          </div>
        </div>
      ))}
      <datalist id="product-categories">
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <Button
        variant="outline"
        className="w-full"
        onClick={() =>
          onChange([...value, { id: uid(), name: "", price: 0, category: categories[0] }])
        }
      >
        <Plus className="h-4 w-4 mr-1" /> Adicionar produto
      </Button>
    </div>
  );
}
