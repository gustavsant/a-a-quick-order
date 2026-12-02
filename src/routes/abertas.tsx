import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Printer,
  CheckCircle2,
  Clock,
  XCircle,
  Eye,
  MoreVertical,
  Trash2,
  Pencil,
  Inbox,
  Smartphone,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Receipt } from "@/components/Receipt";
import { formatBRL } from "@/lib/format";
import { useOrders, useSettings } from "@/lib/queries";
import { useOrderCommands } from "@/lib/orderCommands";
import { PAYMENT_LABELS, type Order, type PaymentMethod } from "@/lib/types";

export const Route = createFileRoute("/abertas")({
  component: Abertas,
});

function Abertas() {
  const settings = useSettings();
  const { data, isPending } = useOrders({ status: "pending", limit: 500 });
  const cmd = useOrderCommands();
  const navigate = useNavigate();
  const [detailsId, setDetailsId] = useState<string | null>(null);

  const open = useMemo(() => data?.orders ?? [], [data]);
  const detailsOrder = useMemo(
    () => open.find((o) => o.id === detailsId) || null,
    [open, detailsId],
  );
  const totalAberto = data?.sum ?? 0;
  const edit = (o: Order) => navigate({ to: "/", search: { editar: o.id } });

  return (
    <AppShell title="Abertas">
      <div className="p-4 lg:p-8 max-w-5xl mx-auto pb-24 lg:pb-8">
        <header className="mb-4 lg:mb-6 flex items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl lg:text-4xl font-display font-bold">Comandas Abertas</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {open.length} pendente(s) ·{" "}
              <span className="text-primary font-semibold">{formatBRL(totalAberto)}</span>
            </p>
          </div>
          <Button
            asChild
            className="bg-gradient-to-r from-[var(--primary)] to-[var(--primary-glow)] text-primary-foreground"
          >
            <Link to="/">+ Nova</Link>
          </Button>
        </header>

        {!isPending && open.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="p-10 text-center">
              <Inbox className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
              <p className="text-muted-foreground text-sm">
                Nenhuma comanda aberta. Tudo em dia! 🎉
              </p>
              <Button asChild className="mt-4" variant="outline">
                <Link to="/">Criar nova comanda</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {open.map((o) => (
              <Card
                key={o.id}
                className="border-0 shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-md)] transition animate-in fade-in"
              >
                <CardContent className="p-3 lg:p-4">
                  <button
                    onClick={() => setDetailsId(o.id)}
                    className="w-full flex items-center gap-3 text-left"
                  >
                    <div className="h-12 w-12 lg:h-14 lg:w-14 rounded-2xl bg-gradient-to-br from-[var(--primary)] to-[var(--primary-glow)] text-primary-foreground flex items-center justify-center font-display font-bold text-xs lg:text-sm shadow-[var(--shadow-glow)] shrink-0">
                      #{o.number}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate">{o.customerName || "Sem nome"}</div>
                      <div className="text-[11px] lg:text-xs text-muted-foreground truncate">
                        {new Date(o.createdAt).toLocaleString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        · {o.items.length} item(ns)
                        {o.createdBy && (
                          <>
                            {" "}
                            · <Smartphone className="inline h-3 w-3 -mt-0.5" /> {o.createdBy}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-display font-bold text-lg lg:text-xl text-primary whitespace-nowrap">
                        {formatBRL(o.total)}
                      </div>
                      <Badge
                        variant="outline"
                        className="mt-0.5 text-[color:var(--warning-foreground)] border-[color:var(--warning)] bg-[color:var(--warning)]/20"
                      >
                        <Clock className="h-3 w-3 mr-1" /> Pendente
                      </Badge>
                    </div>
                  </button>

                  <div className="mt-3 grid grid-cols-4 gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-10"
                      onClick={() => edit(o)}
                      aria-label="Editar"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-10"
                      onClick={() => cmd.print(o)}
                      aria-label="Imprimir"
                    >
                      <Printer className="h-4 w-4" />
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="sm"
                          className="h-10 bg-[color:var(--success)] text-[color:var(--success-foreground)] hover:opacity-90"
                          aria-label="Marcar como paga"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
                          <DropdownMenuItem key={m} onClick={() => cmd.markPaid(o, m)}>
                            Pago em {PAYMENT_LABELS[m]}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-10"
                          aria-label="Mais ações"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setDetailsId(o.id)}>
                          <Eye className="h-4 w-4 mr-2" /> Ver recibo
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => edit(o)}>
                          <Pencil className="h-4 w-4 mr-2" /> Editar itens
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => cmd.cancel(o)} className="text-orange-600">
                          <XCircle className="h-4 w-4 mr-2" /> Cancelar comanda
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => cmd.remove(o)}
                          className="text-destructive"
                        >
                          <Trash2 className="h-4 w-4 mr-2" /> Excluir
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!detailsOrder} onOpenChange={(v) => !v && setDetailsId(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Comanda #{detailsOrder?.number}</DialogTitle>
          </DialogHeader>
          {detailsOrder && (
            <div className="space-y-4">
              <div className="bg-muted/40 rounded-xl p-3 text-sm space-y-1">
                <div>
                  <span className="text-muted-foreground">Cliente:</span>{" "}
                  <strong>{detailsOrder.customerName || "—"}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Criada:</span>{" "}
                  {new Date(detailsOrder.createdAt).toLocaleString("pt-BR")}
                  {detailsOrder.createdBy ? ` · ${detailsOrder.createdBy}` : ""}
                </div>
                <div>
                  <span className="text-muted-foreground">Total:</span>{" "}
                  <strong className="text-primary">{formatBRL(detailsOrder.total)}</strong>
                </div>
              </div>
              <div className="rounded-xl border bg-white p-3 overflow-x-auto">
                <Receipt order={detailsOrder} settings={settings} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  onClick={async () =>
                    (await cmd.cancel(detailsOrder)) !== false && setDetailsId(null)
                  }
                  className="h-11 text-orange-600 border-orange-300"
                >
                  <XCircle className="h-4 w-4 mr-1" /> Cancelar
                </Button>
                <Button
                  variant="outline"
                  onClick={async () =>
                    (await cmd.remove(detailsOrder)) !== false && setDetailsId(null)
                  }
                  className="h-11 text-destructive border-destructive/40"
                >
                  <Trash2 className="h-4 w-4 mr-1" /> Excluir
                </Button>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            {detailsOrder && (
              <>
                <Button variant="outline" onClick={() => edit(detailsOrder)}>
                  <Pencil className="h-4 w-4 mr-1" /> Editar
                </Button>
                <Button variant="outline" onClick={() => cmd.print(detailsOrder)}>
                  <Printer className="h-4 w-4 mr-1" /> Reimprimir
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
