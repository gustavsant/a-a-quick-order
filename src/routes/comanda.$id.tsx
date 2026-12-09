import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChefHat,
  CheckCircle2,
  Combine,
  Loader2,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  Scale,
  ReceiptText,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Composer } from "@/components/order/Composer";
import { ItemDialog } from "@/components/order/MenuPicker";
import { MergeDialog } from "@/components/order/MergeDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/api";
import { formatBRL, formatKg } from "@/lib/format";
import { useOrder, useOrderActions, useSettings } from "@/lib/queries";
import {
  billOf,
  PAYMENT_LABELS,
  type Order,
  type OrderItem,
  type PaymentMethod,
  type Settings,
} from "@/lib/types";

export const Route = createFileRoute("/comanda/$id")({
  validateSearch: (s: Record<string, unknown>): { lancar?: boolean } =>
    s.lancar === true || s.lancar === "1" || s.lancar === 1 ? { lancar: true } : {},
  component: ComandaPage,
});

const when = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

const pct = (n: number) => `${String(n).replace(".", ",")}%`;

function ComandaPage() {
  const { id } = Route.useParams();
  const { lancar } = Route.useSearch();
  const { data: order, isError } = useOrder(id);

  if (!order) {
    return (
      <AppShell title="Comanda">
        <div className="p-8 text-center">
          {isError ? (
            <>
              <p className="text-muted-foreground">
                Comanda não encontrada (pode ter sido excluída).
              </p>
              <Button asChild className="mt-4">
                <Link to="/abertas">Ver comandas abertas</Link>
              </Button>
            </>
          ) : (
            <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
          )}
        </div>
      </AppShell>
    );
  }
  if (lancar && order.status === "pending") return <Launch order={order} />;
  return <Detail order={order} />;
}

// ----------------------------------------------------------- lançar itens
function Launch({ order }: { order: Order }) {
  const settings = useSettings();
  const { addItems } = useOrderActions();
  const navigate = useNavigate();
  const key = `qo.lancar.${order.id}`;
  const [items, setItems] = useState<OrderItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]") as OrderItem[];
    } catch {
      return [];
    }
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    try {
      if (items.length) localStorage.setItem(key, JSON.stringify(items));
      else localStorage.removeItem(key);
    } catch {
      /* sem espaço/privado */
    }
  }, [key, items]);

  const back = () =>
    navigate({ to: "/comanda/$id", params: { id: order.id }, search: {}, replace: true });

  async function confirm() {
    if (saving || !items.length) return;
    setSaving(true);
    try {
      const r = await addItems(order.id, items);
      setItems([]);
      const n = items.reduce((s, it) => s + it.qty, 0);
      toast.success(
        `${n} ${n === 1 ? "item lançado" : "itens lançados"} na comanda #${order.number}`,
      );
      if (!r.navigated) back();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title={`Lançar · #${order.number}`}>
      <div className="p-4 lg:p-8 max-w-7xl mx-auto pb-40 lg:pb-8">
        <header className="mb-4 lg:mb-6">
          <div className="eyebrow">Lançar itens · Comanda #{order.number}</div>
          <h1 className="text-[2rem] lg:text-5xl font-display leading-tight">
            {order.customerName || "Sem nome"}
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Consumo até agora: {formatBRL(order.total)}
          </p>
        </header>
        <Composer
          products={settings.products}
          items={items}
          onItemsChange={setItems}
          cartTitle="Novo pedido"
          confirmLabel="Lançar na comanda"
          confirmShort="Lançar"
          onConfirm={confirm}
          onCancel={back}
          saving={saving}
        />
      </div>
    </AppShell>
  );
}

// ------------------------------------------------------------- detalhe
function Detail({ order }: { order: Order }) {
  const settings = useSettings();
  const actions = useOrderActions();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<OrderItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  const open = order.status === "pending";
  const merged = order.mergedInto;
  const bill = billOf(order, settings.serviceRate);
  // mesclada: mostra o que ela tinha (a cópia guardada na mescla), só para consulta
  const movedTotal = order.mergedTotal ?? 0;
  const items = useMemo(
    () =>
      [...(order.mergedInto ? (order.mergedItems ?? []) : order.items)].sort((a, b) =>
        (a.addedAt ?? order.createdAt).localeCompare(b.addedAt ?? order.createdAt),
      ),
    [order],
  );

  const launch = () =>
    navigate({ to: "/comanda/$id", params: { id: order.id }, search: { lancar: true } });
  const printBill = () => actions.print(order, { kind: "conferencia" });

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const cancelOrder = () =>
    confirm(`Cancelar a comanda #${order.number}? Ela fica no histórico como cancelada.`) &&
    run(() => actions.cancel(order.id), "Comanda cancelada");
  const reopen = () => run(() => actions.reopen(order.id), `Comanda #${order.number} reaberta`);
  const removeOrder = async () => {
    if (!confirm(`Excluir definitivamente a comanda #${order.number}?`)) return;
    if (await run(() => actions.remove(order.id), "Comanda excluída")) navigate({ to: "/abertas" });
  };

  const statusBadge = merged ? (
    <Badge variant="outline" className="text-muted-foreground">
      <Combine className="h-3 w-3 mr-1" /> Mesclada na #{merged.number}
    </Badge>
  ) : order.status === "paid" ? (
    <Badge className="bg-[color:var(--success)] text-[color:var(--success-foreground)] border-0">
      <CheckCircle2 className="h-3 w-3 mr-1" /> Paga
      {order.paymentMethod ? ` · ${PAYMENT_LABELS[order.paymentMethod]}` : ""}
    </Badge>
  ) : order.status === "cancelled" ? (
    <Badge variant="outline" className="text-muted-foreground line-through decoration-1">
      Cancelada
    </Badge>
  ) : (
    <Badge
      variant="outline"
      className="text-[color:var(--warning-foreground)] border-[color:var(--warning)] bg-[color:var(--warning)]/15"
    >
      Aberta
    </Badge>
  );

  return (
    <AppShell title={`Comanda #${order.number}`}>
      <div className="p-4 lg:p-8 max-w-6xl mx-auto pb-40 lg:pb-8">
        <Link
          to={open ? "/abertas" : "/historico"}
          className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground mb-3"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {open ? "Comandas abertas" : "Histórico"}
        </Link>

        <header className="mb-5 lg:mb-7 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="eyebrow">Comanda #{order.number}</span>
              {statusBadge}
            </div>
            <h1 className="text-[2rem] lg:text-5xl font-display leading-tight break-words">
              {order.customerName || "Sem nome"}
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Aberta em {when(order.createdAt)}
              {order.createdBy ? ` · ${order.createdBy}` : ""}
              {order.paidAt && order.status === "paid" ? ` · Paga em ${when(order.paidAt)}` : ""}
            </p>
            {order.notes && (
              <p className="text-sm mt-1 italic whitespace-pre-line">{order.notes}</p>
            )}
            {!!order.mergedFrom?.length && (
              <p className="text-sm mt-1 text-muted-foreground">
                <Combine className="inline h-3.5 w-3.5 -mt-0.5 mr-1" />
                Inclui{" "}
                {order.mergedFrom
                  .map((m) => `#${m.number}${m.customerName ? ` (${m.customerName})` : ""}`)
                  .join(", ")}
              </p>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Mais ações">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setInfoOpen(true)}>
                <Pencil className="h-4 w-4 mr-2" /> Editar nome e observação
              </DropdownMenuItem>
              {!merged && (
                <DropdownMenuItem onClick={printBill}>
                  <ReceiptText className="h-4 w-4 mr-2" /> Imprimir conferência
                </DropdownMenuItem>
              )}
              {open && (
                <DropdownMenuItem onClick={() => setMergeOpen(true)}>
                  <Combine className="h-4 w-4 mr-2" /> Mesclar com outra comanda
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {open ? (
                <DropdownMenuItem onClick={cancelOrder}>
                  <XCircle className="h-4 w-4 mr-2" /> Cancelar comanda
                </DropdownMenuItem>
              ) : merged ? null : (
                <DropdownMenuItem onClick={reopen}>
                  <RotateCcw className="h-4 w-4 mr-2" /> Reabrir comanda
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={removeOrder} className="text-destructive">
                <Trash2 className="h-4 w-4 mr-2" /> Excluir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {merged && (
          <Card className="mb-4 lg:mb-6 border-primary/30 bg-primary/5 shadow-none">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <Combine className="h-6 w-6 text-primary shrink-0" />
              <div className="flex-1 text-sm">
                Esta comanda foi <strong>mesclada na comanda #{merged.number}</strong>
                {merged.customerName ? ` (${merged.customerName})` : ""} em {when(merged.at)}
                {merged.by ? ` por ${merged.by}` : ""}. Os itens abaixo e a conta passaram para lá:
                é na #{merged.number} que se cobra.
              </div>
              <Button asChild size="sm">
                <Link to="/comanda/$id" params={{ id: merged.id }} search={{}}>
                  Abrir comanda #{merged.number}
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6 items-start">
          {/* Consumo */}
          <Card className="border-0 shadow-[var(--shadow-md)] lg:col-span-2">
            <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
              <CardTitle>
                Consumo
                {merged && items.length > 0 && (
                  <span className="ml-2 align-middle text-xs font-sans font-normal tracking-normal normal-case text-muted-foreground">
                    transferido para a #{merged.number}
                  </span>
                )}
              </CardTitle>
              {open && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={launch}
                  className="hidden lg:inline-flex"
                >
                  <Plus className="h-4 w-4" /> Lançar itens
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {items.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-sm text-muted-foreground">
                    {merged
                      ? `Os itens foram para a comanda #${merged.number}.`
                      : "Nenhum item lançado ainda."}
                  </p>
                  {open && (
                    <Button onClick={launch}>
                      <Plus className="h-4 w-4" /> Lançar itens
                    </Button>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {items.map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        disabled={!open}
                        onClick={() => setEditing(it)}
                        className="w-full flex items-start gap-3 py-3 text-left enabled:hover:bg-muted/50 -mx-2 px-2 transition-colors"
                      >
                        {it.weightKg ? (
                          <span className="w-9 shrink-0 pt-0.5 flex justify-center">
                            <Scale
                              className="h-5 w-5 text-[color:var(--gold)]"
                              aria-label="por peso"
                            />
                          </span>
                        ) : (
                          <span className="font-display text-2xl leading-none tabular-nums w-9 shrink-0 pt-0.5">
                            {it.qty}×
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 font-medium">
                            {it.kitchen && (
                              <ChefHat
                                className="h-4 w-4 shrink-0 text-[color:var(--gold)]"
                                aria-label="cozinha"
                              />
                            )}
                            <span className="break-words">{it.name}</span>
                          </div>
                          {it.weightKg && (
                            <div className="text-sm tabular-nums">
                              {formatKg(it.weightKg)}{" "}
                              <span className="text-muted-foreground">
                                × {formatBRL(it.pricePerKg ?? 0)}/kg
                              </span>
                            </div>
                          )}
                          {it.notes && (
                            <div className="text-sm italic text-muted-foreground">{it.notes}</div>
                          )}
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {[when(it.addedAt ?? order.createdAt), it.addedBy]
                              .filter(Boolean)
                              .join(" · ")}
                            {it.mergedFrom && (
                              <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-sm bg-muted px-1 py-px">
                                <Combine className="h-2.5 w-2.5" /> da #{it.mergedFrom}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-medium tabular-nums">
                            {formatBRL(it.qty * it.unitPrice)}
                          </div>
                          {!it.weightKg && (
                            <div className="text-[11px] text-muted-foreground tabular-nums">
                              {formatBRL(it.unitPrice)} un.
                            </div>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <div className="space-y-4 lg:space-y-6 lg:sticky lg:top-4">
            {/* Conta */}
            <Card
              className="border-0 overflow-hidden"
              style={{ background: "var(--gradient-hero)" }}
            >
              <CardContent className="p-6 lg:p-7 text-white space-y-1.5">
                {merged ? (
                  <>
                    <div className="eyebrow !text-[color:var(--gold)]">
                      Transferido para a #{merged.number}
                    </div>
                    <div className="font-display text-5xl lg:text-6xl tabular-nums">
                      {formatBRL(movedTotal)}
                    </div>
                    <p className="text-sm text-white/70 pt-1">
                      Consumo desta comanda. A conta (com serviço) é cobrada na #{merged.number}.
                    </p>
                    <div className="hidden lg:grid gap-2 pt-5">
                      <Button asChild className="h-11 bg-gold text-sidebar hover:bg-gold/90">
                        <Link to="/comanda/$id" params={{ id: merged.id }} search={{}}>
                          <Combine className="h-4 w-4" /> Abrir comanda #{merged.number}
                        </Link>
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <Row label="Consumo" value={formatBRL(bill.subtotal)} />
                    {bill.rate > 0 && (
                      <Row
                        label={`Taxa de serviço (${pct(bill.rate)})`}
                        value={formatBRL(bill.fee)}
                      />
                    )}
                    <span className="rule-gold !my-4" />
                    <div className="eyebrow !text-[color:var(--gold)]">
                      {bill.rate > 0 ? `Total com serviço` : "Total"}
                    </div>
                    <div className="font-display text-5xl lg:text-6xl tabular-nums">
                      {formatBRL(bill.total)}
                    </div>
                    {order.status === "paid" && <ServiceToggle order={order} />}
                    <div className="hidden lg:grid gap-2 pt-5">
                      {open ? (
                        <>
                          <Button
                            className="h-11 bg-gold text-sidebar hover:bg-gold/90"
                            onClick={launch}
                          >
                            <Plus className="h-4 w-4" /> Lançar itens
                          </Button>
                          <Button
                            variant="outline"
                            className="h-11 bg-transparent text-white border-white/25 hover:bg-white/10 hover:text-white"
                            onClick={printBill}
                          >
                            <ReceiptText className="h-4 w-4" /> Imprimir conferência
                          </Button>
                          <Button
                            variant="outline"
                            className="h-11 bg-transparent text-white border-white/25 hover:bg-white/10 hover:text-white"
                            onClick={() => setCloseOpen(true)}
                            disabled={busy}
                          >
                            <CheckCircle2 className="h-4 w-4" /> Fechar conta
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="outline"
                          className="h-11 bg-transparent text-white border-white/25 hover:bg-white/10 hover:text-white"
                          onClick={printBill}
                        >
                          <Printer className="h-4 w-4" /> Reimprimir conta
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Pedidos enviados à cozinha */}
            {!!order.tickets?.length && (
              <Card className="border-0 shadow-[var(--shadow-md)]">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2">
                    <ChefHat className="h-5 w-5 text-[color:var(--gold)]" /> Pedidos da cozinha
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y divide-border">
                    {[...order.tickets].reverse().map((t) => (
                      <li key={t.n} className="py-2.5 flex items-start gap-3">
                        <div className="flex-1 min-w-0 text-sm">
                          <div className="font-medium">
                            Pedido {t.n}{" "}
                            <span className="text-muted-foreground font-normal">
                              · {when(t.at)}
                              {t.by ? ` · ${t.by}` : ""}
                            </span>
                          </div>
                          {t.lines.map((l, i) => (
                            <div
                              key={i}
                              className={
                                l.kind === "cancel" ? "line-through text-muted-foreground" : ""
                              }
                            >
                              {l.kind === "change" ? "obs: " : ""}
                              {l.qty}x {l.name}
                              {l.notes ? (
                                <span className="italic text-muted-foreground"> — {l.notes}</span>
                              ) : null}
                            </div>
                          ))}
                        </div>
                        <Button
                          size="icon"
                          variant="outline"
                          className="h-9 w-9 shrink-0"
                          onClick={() => actions.print(order, { kind: "pedido", ticket: t.n })}
                          aria-label={`Reimprimir pedido ${t.n}`}
                        >
                          <Printer className="h-4 w-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>

      {/* Barra fixa — celular */}
      <div className="no-print lg:hidden fixed left-0 right-0 z-30 pb-[calc(64px+env(safe-area-inset-bottom))] bottom-0 pointer-events-none">
        <div
          className="pointer-events-auto px-4 pt-3 pb-3 text-white border-t border-white/10 flex items-center gap-2"
          style={{ background: "var(--gradient-hero)" }}
        >
          <div className="min-w-0 mr-auto">
            <div className="eyebrow !text-[0.625rem] !text-[color:var(--gold)] leading-none">
              {merged
                ? `Foi para a #${merged.number}`
                : bill.rate > 0
                  ? `Total c/ serviço`
                  : "Total"}
            </div>
            <div className="font-display text-2xl leading-tight mt-0.5 tabular-nums">
              {formatBRL(merged ? movedTotal : bill.total)}
            </div>
          </div>
          {open ? (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className="h-11 px-3 bg-transparent text-white border-white/25 hover:bg-white/10 hover:text-white"
                  >
                    Conta
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="top">
                  <DropdownMenuItem onClick={printBill}>
                    <ReceiptText className="h-4 w-4 mr-2" /> Imprimir conferência
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setCloseOpen(true)}>
                    <CheckCircle2 className="h-4 w-4 mr-2" /> Fechar conta
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button className="h-11 bg-gold text-sidebar hover:bg-gold/90" onClick={launch}>
                <Plus className="h-4 w-4" /> Lançar
              </Button>
            </>
          ) : merged ? (
            <Button asChild className="h-11 bg-gold text-sidebar hover:bg-gold/90">
              <Link to="/comanda/$id" params={{ id: merged.id }} search={{}}>
                <Combine className="h-4 w-4" /> Abrir #{merged.number}
              </Link>
            </Button>
          ) : (
            <Button
              variant="outline"
              className="h-11 bg-transparent text-white border-white/25 hover:bg-white/10 hover:text-white"
              onClick={printBill}
            >
              <Printer className="h-4 w-4" /> Reimprimir
            </Button>
          )}
        </div>
      </div>

      <ItemDialog
        open={!!editing}
        mode="edit"
        busy={busy}
        name={editing?.name ?? ""}
        kitchen={editing?.kitchen}
        askPrice={!!settings.products.find((p) => p.id === editing?.productId)?.custom}
        pricePerKg={editing?.weightKg ? (editing.pricePerKg ?? 0) : undefined}
        initial={{
          qty: editing?.qty ?? 1,
          notes: editing?.notes,
          unitPrice: editing?.unitPrice ?? 0,
          weightKg: editing?.weightKg,
        }}
        onClose={() => setEditing(null)}
        onSave={async (d) => {
          if (!editing) return;
          const ok = await run(() =>
            actions.updateItem(order.id, editing.id, {
              qty: d.qty,
              notes: d.notes ?? null,
              unitPrice: d.unitPrice,
              ...(d.weightKg ? { weightKg: d.weightKg } : {}),
            }),
          );
          if (ok) setEditing(null);
        }}
        onRemove={async () => {
          if (!editing) return;
          const what = editing.weightKg
            ? `${editing.name} (${formatKg(editing.weightKg)})`
            : `${editing.qty}x ${editing.name}`;
          const msg = editing.kitchen
            ? `Cancelar ${what}? A cozinha recebe o cancelamento.`
            : `Cancelar ${what}?`;
          if (!confirm(msg)) return;
          const ok = await run(() => actions.removeItem(order.id, editing.id), "Item cancelado");
          if (ok) setEditing(null);
        }}
      />

      <CloseDialog
        open={closeOpen}
        order={order}
        settings={settings}
        onClose={() => setCloseOpen(false)}
        onPrint={(rate) => actions.print(order, { kind: "conferencia", serviceRate: rate })}
        onConfirm={async (m, rate) => {
          const ok = await run(
            () => actions.close(order.id, m, rate),
            `Comanda #${order.number} fechada (${PAYMENT_LABELS[m]})`,
          );
          if (ok) {
            setCloseOpen(false);
            navigate({ to: "/abertas" });
          }
        }}
        busy={busy}
      />

      <MergeDialog anchor={order} open={mergeOpen} onOpenChange={setMergeOpen} />

      <InfoDialog
        open={infoOpen}
        order={order}
        onClose={() => setInfoOpen(false)}
        onSave={async (customerName, notes) => {
          const ok = await run(() =>
            actions.updateInfo(order.id, { customerName, notes: notes || null }),
          );
          if (ok) setInfoOpen(false);
        }}
        busy={busy}
      />
    </AppShell>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm text-white/75">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

// ------------------------------------------------------- fechar a conta
function CloseDialog({
  open,
  order,
  settings,
  onClose,
  onPrint,
  onConfirm,
  busy,
}: {
  open: boolean;
  order: Order;
  settings: Settings;
  onClose: () => void;
  onPrint: (rate: number) => void;
  onConfirm: (m: PaymentMethod, rate: number) => void;
  busy: boolean;
}) {
  const [withFee, setWithFee] = useState(settings.serviceRate > 0);
  const [method, setMethod] = useState<PaymentMethod | undefined>();
  useEffect(() => {
    if (open) {
      setWithFee(settings.serviceRate > 0);
      setMethod(undefined);
    }
  }, [open, settings.serviceRate]);

  const rate = withFee ? settings.serviceRate : 0;
  const bill = billOf({ ...order, status: "pending" }, rate);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-semibold">Fechar conta</DialogTitle>
          <DialogDescription>
            Comanda #{order.number}
            {order.customerName ? ` · ${order.customerName}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Consumo</span>
            <span className="tabular-nums">{formatBRL(bill.subtotal)}</span>
          </div>
          {settings.serviceRate > 0 && (
            <label className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <Switch checked={withFee} onCheckedChange={setWithFee} />
                Taxa de serviço ({pct(settings.serviceRate)})
              </span>
              <span className="tabular-nums">{formatBRL(bill.fee)}</span>
            </label>
          )}
          <div className="border-t pt-3 flex items-baseline justify-between">
            <span className="eyebrow">{rate > 0 ? "Total com serviço" : "Total"}</span>
            <span className="font-display text-4xl tabular-nums">{formatBRL(bill.total)}</span>
          </div>
        </div>

        <div>
          <Label className="eyebrow">Forma de pagamento</Label>
          <div className="grid grid-cols-3 gap-2 mt-2">
            {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`h-11 rounded-sm border text-xs uppercase tracking-[0.1em] transition ${
                  method === m
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input hover:border-foreground/40"
                }`}
              >
                {PAYMENT_LABELS[m]}
              </button>
            ))}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2 flex-col-reverse sm:flex-row">
          <Button variant="outline" className="h-11" onClick={() => onPrint(rate)}>
            <ReceiptText className="h-4 w-4" /> Conferência
          </Button>
          <Button
            className="h-11"
            disabled={!method || busy}
            onClick={() => method && onConfirm(method, rate)}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Confirmar pagamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------- nome e observação
function InfoDialog({
  open,
  order,
  onClose,
  onSave,
  busy,
}: {
  open: boolean;
  order: Order;
  onClose: () => void;
  onSave: (customerName: string, notes: string) => void;
  busy: boolean;
}) {
  const [name, setName] = useState(order.customerName ?? "");
  const [notes, setNotes] = useState(order.notes ?? "");
  useEffect(() => {
    if (open) {
      setName(order.customerName ?? "");
      setNotes(order.notes ?? "");
    }
  }, [open, order.customerName, order.notes]);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return toast.error("Informe o hóspede, quarto ou mesa");
            onSave(name.trim(), notes.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle className="font-display text-3xl font-semibold">
              Comanda #{order.number}
            </DialogTitle>
          </DialogHeader>
          <div>
            <Label htmlFor="info-name" className="eyebrow">
              Hóspede / quarto / mesa
            </Label>
            <Input
              id="info-name"
              className="h-12 mt-1.5"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
            />
          </div>
          <div>
            <Label htmlFor="info-notes" className="eyebrow">
              Observação da comanda
            </Label>
            <Input
              id="info-notes"
              className="h-12 mt-1.5"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
            />
          </div>
          <DialogFooter>
            <Button type="submit" className="h-11" disabled={busy}>
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Conta paga: marca se o cliente pagou a taxa de serviço (entra nas gorjetas).
 * Vale também para contas antigas, de antes de o sistema registrar a taxa.
 */
function ServiceToggle({ order }: { order: Order }) {
  const settings = useSettings();
  const actions = useOrderActions();
  const [busy, setBusy] = useState(false);
  const rate = (order.serviceRate ?? 0) > 0 ? order.serviceRate! : settings.serviceRate || 10;
  const unknown = order.serviceRate === undefined;
  const paid = (order.serviceRate ?? 0) > 0;

  async function mark(withFee: boolean) {
    setBusy(true);
    try {
      await actions.markService([order.id], withFee ? rate : 0);
      toast.success(
        withFee
          ? `Taxa de ${pct(rate)} contada nas gorjetas`
          : "Marcada como paga sem a taxa de serviço",
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="mt-4 rounded-sm bg-white/10 px-3 py-2.5 text-sm"
      role="group"
      aria-label="Taxa de serviço"
    >
      {unknown ? (
        <>
          <p className="text-white/80">
            Paga antes de o sistema registrar a taxa. O cliente pagou os {pct(rate)}?
          </p>
          <div className="flex gap-2 mt-2">
            <Button
              size="sm"
              className="bg-gold text-sidebar hover:bg-gold/90"
              disabled={busy}
              onClick={() => mark(true)}
            >
              Pagou {pct(rate)}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="bg-transparent text-white border-white/40 hover:bg-white/10 hover:text-white"
              disabled={busy}
              onClick={() => mark(false)}
            >
              Não pagou
            </Button>
          </div>
        </>
      ) : (
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span>
            Cliente pagou os {pct(rate)}
            <span className="block text-xs text-white/65">
              {paid ? "Conta nas gorjetas" : "Não entra nas gorjetas"}
            </span>
          </span>
          <Switch
            checked={paid}
            disabled={busy}
            onCheckedChange={(v) => mark(v)}
            aria-label={`Cliente pagou a taxa de serviço de ${pct(rate)}`}
          />
        </label>
      )}
    </div>
  );
}
