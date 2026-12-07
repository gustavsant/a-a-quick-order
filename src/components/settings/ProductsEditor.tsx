import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  Loader2,
  Plus,
  Scale,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/api";
import { uid } from "@/lib/format";
import { menuImageUrl, uploadMenuImage } from "@/lib/images";
import type { Product } from "@/lib/types";

/** Editor da lista de produtos (controlado: quem usa decide quando salvar). */
export function ProductsEditor({
  value,
  onChange,
  menuFields = false,
}: {
  value: Product[];
  onChange: React.Dispatch<React.SetStateAction<Product[]>>;
  /** mostra foto, descrição e “aparece no cardápio digital” de cada prato */
  menuFields?: boolean;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  // atualização funcional: a foto chega depois do envio e não pode desfazer o que foi digitado
  const update = (id: string, patch: Partial<Product>) =>
    onChange((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const toggleOpen = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const move = (i: number, d: -1 | 1) =>
    onChange((list) => {
      const next = [...list];
      const j = i + d;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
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
                onClick={() => onChange((list) => list.filter((x) => x.id !== p.id))}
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
            {menuFields && (
              <button
                type="button"
                onClick={() => toggleOpen(p.id)}
                aria-expanded={open.has(p.id)}
                aria-controls={`menu-fields-${p.id}`}
                className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground rounded-sm py-1"
              >
                {p.photo ? (
                  <img
                    src={menuImageUrl(p.photo)}
                    alt=""
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
                Foto e descrição
                {(p.photo || p.description) && (
                  <Check
                    className="h-3.5 w-3.5 text-[color:var(--success)]"
                    aria-label="preenchido"
                  />
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${open.has(p.id) ? "rotate-180" : ""}`}
                />
              </button>
            )}
          </div>
          {menuFields && open.has(p.id) && (
            <MenuFields product={p} update={(patch) => update(p.id, patch)} />
          )}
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
          onChange((list) => [...list, { id: uid(), name: "", price: 0, category: categories[0] }])
        }
      >
        <Plus className="h-4 w-4 mr-1" /> Adicionar produto
      </Button>
    </div>
  );
}

/** Foto, descrição e visibilidade de um prato no cardápio digital. */
function MenuFields({
  product: p,
  update,
}: {
  product: Product;
  update: (patch: Partial<Product>) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const label = p.name.trim() || "produto";

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      update({ photo: await uploadMenuImage(file, "photo") });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div
      id={`menu-fields-${p.id}`}
      className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 pt-3 mt-1 border-t border-border/70"
    >
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label={p.photo ? `Trocar foto de ${label}` : `Enviar foto de ${label}`}
          className="relative h-[5.5rem] w-[5.5rem] rounded-sm overflow-hidden border border-dashed bg-background flex flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors"
        >
          {p.photo ? (
            <img
              src={menuImageUrl(p.photo)}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <>
              <Camera className="h-5 w-5" />
              Enviar foto
            </>
          )}
          {busy && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/40">
              <Loader2 className="h-5 w-5 animate-spin text-white" />
            </span>
          )}
        </button>
        {p.photo && (
          <button
            type="button"
            onClick={() => update({ photo: undefined })}
            className="w-full text-[11px] text-destructive hover:underline"
          >
            Remover foto
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </div>
      <div className="space-y-2 min-w-0">
        <Textarea
          rows={2}
          maxLength={400}
          className="min-h-0 text-sm"
          placeholder="Descrição: ingredientes, acompanhamentos, serve quantos…"
          aria-label={`Descrição de ${label}`}
          value={p.description ?? ""}
          onChange={(e) => update({ description: e.target.value || undefined })}
        />
        <Textarea
          rows={2}
          maxLength={400}
          className="min-h-0 text-sm"
          placeholder="Descrição em inglês (opcional)"
          aria-label={`Descrição de ${label} em inglês`}
          value={p.descriptionEn ?? ""}
          onChange={(e) => update({ descriptionEn: e.target.value || undefined })}
        />
        <label className="flex items-center gap-2 text-xs">
          <Switch
            checked={!p.custom && !p.menuHidden}
            disabled={p.custom}
            onCheckedChange={(v) => update({ menuHidden: v ? undefined : true })}
            aria-label={`${label} aparece no cardápio digital`}
          />
          Aparece no cardápio digital
        </label>
        {p.custom && (
          <p className="text-[11px] text-muted-foreground">
            Itens de preço livre não aparecem no cardápio digital.
          </p>
        )}
      </div>
    </div>
  );
}
