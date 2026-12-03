import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, ArrowDown, ArrowUpDown, Combine, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError, errorMessage } from "@/lib/api";
import { formatBRL } from "@/lib/format";
import { useOrderActions, useOrders, useSettings } from "@/lib/queries";
import { billOf, type Order } from "@/lib/types";

/** Segundos até o botão da confirmação final ser liberado (evita toque duplo). */
const HOLD_SECONDS = 2;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const countOf = (o: Order) => o.items.reduce((n, it) => n + it.qty, 0);
const itens = (n: number) => `${n} ${n === 1 ? "item" : "itens"}`;
const label = (o: Order) => `#${o.number} · ${o.customerName || "Sem nome"}`;

/**
 * Mesclar duas comandas abertas em uma, com duas confirmações:
 * 1. escolher a outra comanda e ver o resultado (qual sai, qual fica);
 * 2. confirmação final, com o botão liberado só depois de alguns segundos.
 *
 * `anchor`: comanda de onde se abriu (ela fica, a escolhida entra nela —
 * dá para inverter). Sem `anchor`, o primeiro passo é escolher a primeira.
 */
export function MergeDialog({
  anchor,
  open,
  onOpenChange,
}: {
  anchor?: Order;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const settings = useSettings();
  const actions = useOrderActions();
  const navigate = useNavigate();
  const { data } = useOrders({ status: "pending", limit: 500 });
  const [firstId, setFirstId] = useState<string | undefined>(anchor?.id);
  const [otherId, setOtherId] = useState<string>();
  const [keepFirst, setKeepFirst] = useState(true);
  const [step, setStep] = useState<"pick" | "confirm">("pick");
  const [q, setQ] = useState("");
  const [left, setLeft] = useState(HOLD_SECONDS);
  const [busy, setBusy] = useState(false);

  // começa do zero toda vez que abre
  useEffect(() => {
    if (!open) return;
    setFirstId(anchor?.id);
    setOtherId(undefined);
    setKeepFirst(true);
    setStep("pick");
    setQ("");
  }, [open, anchor?.id]);

  // segunda camada: o botão só libera depois de alguns segundos
  useEffect(() => {
    if (step !== "confirm") return;
    setLeft(HOLD_SECONDS);
    const t = setInterval(() => setLeft((n) => (n > 0 ? n - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [step]);

  const pending = useMemo(() => data?.orders ?? [], [data]);
  // dados sempre atualizados (outro aparelho pode ter mexido nas comandas)
  const find = (id?: string) =>
    id ? (pending.find((o) => o.id === id) ?? (anchor?.id === id ? anchor : undefined)) : undefined;
  const first = find(firstId);
  const other = otherId ? pending.find((o) => o.id === otherId) : undefined;
  const firstClosed = !!first && first.status !== "pending";

  const source = first && other ? (keepFirst ? other : first) : undefined;
  const target = first && other ? (keepFirst ? first : other) : undefined;
  const result = useMemo(() => {
    if (!source || !target) return undefined;
    const total = Math.round((target.total + source.total) * 100) / 100;
    return billOf({ status: "pending", total }, settings.serviceRate);
  }, [source, target, settings.serviceRate]);

  const choices = useMemo(() => {
    const t = norm(q.trim()).replace("#", "");
    return pending
      .filter((o) => o.id !== firstId)
      .filter((o) => !t || String(o.number) === t || norm(o.customerName ?? "").includes(t));
  }, [pending, firstId, q]);

  // a escolhida deixou de estar aberta (fechada/mesclada em outro aparelho)
  useEffect(() => {
    if (open && !busy && otherId && data && !other) {
      setOtherId(undefined);
      if (step === "confirm") setStep("pick");
      toast.info("A comanda escolhida não está mais aberta. Escolha outra.");
    }
  }, [open, busy, otherId, other, data, step]);

  const closeAll = () => onOpenChange(false);

  async function confirm() {
    if (!source || !target) return;
    setBusy(true);
    try {
      const r = await actions.merge(source.id, target.id);
      toast.success(`Comanda #${r.source.number} mesclada na #${r.target.number}`, {
        description: `${label(r.target)} agora tem ${formatBRL(r.target.total)} de consumo.`,
      });
      closeAll();
      void navigate({ to: "/comanda/$id", params: { id: r.target.id }, search: {} });
    } catch (e) {
      toast.error(errorMessage(e));
      if (e instanceof ApiError && e.status === 409) setStep("pick");
    } finally {
      setBusy(false);
    }
  }

  const list = (orders: Order[], onPick: (o: Order) => void, selected?: string) => (
    <div className="max-h-[38vh] overflow-y-auto -mx-1 px-1 space-y-1.5">
      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          {q ? `Nenhuma comanda aberta com “${q}”.` : "Não há outra comanda aberta para mesclar."}
        </p>
      ) : (
        orders.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => onPick(o)}
            aria-pressed={selected === o.id}
            className={`w-full flex items-center gap-3 rounded-sm border p-2.5 text-left transition-colors ${
              selected === o.id
                ? "border-primary bg-primary/5 ring-1 ring-primary"
                : "hover:bg-muted/60"
            }`}
          >
            <NumberBox n={o.number} />
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{o.customerName || "Sem nome"}</div>
              <div className="text-xs text-muted-foreground">{itens(countOf(o))}</div>
            </div>
            <div className="font-display text-lg tabular-nums text-primary">
              {formatBRL(o.total)}
            </div>
          </button>
        ))
      )}
    </div>
  );

  const searchBox = pending.length > 7 && (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
      <Input
        className="pl-9 h-10"
        placeholder="Buscar nº, quarto ou nome..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
    </div>
  );

  return (
    <>
      {/* -------- 1ª camada: escolher e conferir -------- */}
      <Dialog open={open && step === "pick"} onOpenChange={(v) => !v && closeAll()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-3xl font-semibold flex items-center gap-2.5">
              <Combine className="h-6 w-6 text-[color:var(--gold)]" /> Mesclar comandas
            </DialogTitle>
            <DialogDescription>
              {!first
                ? "Junte duas contas em uma. Primeiro, escolha uma das comandas."
                : `Juntar ${label(first)} com qual comanda? Todos os itens vão para a comanda que fica; a outra é encerrada.`}
            </DialogDescription>
          </DialogHeader>

          {firstClosed ? (
            <p className="text-sm text-destructive">
              A comanda #{first.number} não está mais aberta e não pode ser mesclada.
            </p>
          ) : !first ? (
            <div className="space-y-3">
              {searchBox}
              {list(
                pending.filter(
                  (o) =>
                    !q.trim() ||
                    String(o.number) === q.trim().replace("#", "") ||
                    norm(o.customerName ?? "").includes(norm(q.trim())),
                ),
                (o) => {
                  setFirstId(o.id);
                  setQ("");
                },
              )}
            </div>
          ) : !other || !source || !target || !result ? (
            <div className="space-y-3">
              {searchBox}
              {list(choices, (o) => setOtherId(o.id), otherId)}
            </div>
          ) : (
            <div className="space-y-2">
              <Side order={source} role="sai" />
              <div className="flex items-center justify-center gap-3">
                <ArrowDown className="h-5 w-5 text-muted-foreground" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setKeepFirst((k) => !k)}
                >
                  <ArrowUpDown className="h-4 w-4" /> Inverter
                </Button>
              </div>
              <Side order={target} role="fica" />
              <div className="rounded-sm bg-muted/60 p-3 text-sm">
                Depois de mesclar, a comanda <strong>#{target.number}</strong> fica com{" "}
                <strong>{itens(countOf(source) + countOf(target))}</strong> e consumo de{" "}
                <strong className="tabular-nums">{formatBRL(result.subtotal)}</strong>
                {result.rate > 0 && (
                  <>
                    {" "}
                    (com serviço <strong className="tabular-nums">{formatBRL(result.total)}</strong>
                    )
                  </>
                )}
                .
              </div>
              <button
                type="button"
                className="text-xs text-muted-foreground underline underline-offset-2"
                onClick={() => setOtherId(undefined)}
              >
                Escolher outra comanda
              </button>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={closeAll}>
              Cancelar
            </Button>
            <Button onClick={() => setStep("confirm")} disabled={!source || !target || firstClosed}>
              Continuar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* -------- 2ª camada: confirmação final -------- */}
      <AlertDialog
        open={open && step === "confirm" && !!source && !!target}
        onOpenChange={(v) => !v && !busy && setStep("pick")}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-3xl font-semibold flex items-center gap-2.5">
              <AlertTriangle className="h-6 w-6 text-destructive" /> Confirmar mescla
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-foreground">
                {source && target && result && (
                  <>
                    <p>
                      A comanda <strong>{label(source)}</strong> será{" "}
                      <strong className="text-destructive">encerrada</strong>. Os{" "}
                      {itens(countOf(source))} dela ({formatBRL(source.total)}) passam para a
                      comanda <strong>{label(target)}</strong>, que fica com{" "}
                      <strong className="tabular-nums">{formatBRL(result.subtotal)}</strong> de
                      consumo.
                    </p>
                    <ul className="list-disc pl-5 text-muted-foreground space-y-1">
                      <li>Nada é impresso para a cozinha (os pedidos já foram feitos).</li>
                      <li>
                        <strong className="text-foreground">Não dá para desfazer.</strong>
                      </li>
                    </ul>
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setStep("pick")} disabled={busy}>
              Voltar
            </Button>
            <Button variant="destructive" onClick={confirm} disabled={busy || left > 0}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Combine className="h-4 w-4" />
              )}
              {left > 0 ? `Sim, mesclar (${left})` : "Sim, mesclar"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function NumberBox({ n }: { n: number }) {
  return (
    <div className="h-11 min-w-11 px-1.5 rounded-sm border border-primary/25 bg-secondary/60 text-primary flex items-center justify-center font-display text-lg tabular-nums shrink-0">
      <span className="text-[0.7em] opacity-60 mr-px">#</span>
      {n}
    </div>
  );
}

function Side({ order, role }: { order: Order; role: "sai" | "fica" }) {
  const sai = role === "sai";
  return (
    <div
      className={`flex items-center gap-3 rounded-sm border p-3 ${sai ? "border-dashed" : "border-primary/40 bg-primary/5"}`}
    >
      <NumberBox n={order.number} />
      <div className="flex-1 min-w-0">
        <div className="font-medium truncate">{order.customerName || "Sem nome"}</div>
        <div className="text-xs text-muted-foreground">
          {itens(countOf(order))} · {formatBRL(order.total)}
        </div>
      </div>
      <span
        className={`text-[0.625rem] uppercase tracking-[0.12em] font-semibold px-2 py-1 rounded-sm ${
          sai ? "bg-destructive/10 text-destructive" : "bg-primary text-primary-foreground"
        }`}
      >
        {sai ? "Sai e é encerrada" : "Fica com tudo"}
      </span>
    </div>
  );
}
