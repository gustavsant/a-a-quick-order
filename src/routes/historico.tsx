import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Combine,
  Search,
  Printer,
  CheckCircle2,
  Clock,
  Trash2,
  Filter,
  RotateCcw,
  Loader2,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { errorMessage } from "@/lib/api";
import { formatBRL } from "@/lib/format";
import { useOrderActions, useOrders, useSettings } from "@/lib/queries";
import { billOf, PAYMENT_LABELS, type Order, type OrderStatus } from "@/lib/types";

export const Route = createFileRoute("/historico")({
  component: Historico,
});

const PAGE = 50;

function Historico() {
  const settings = useSettings();
  const actions = useOrderActions();
  const navigate = useNavigate();
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | OrderStatus>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [showFilters, setShowFilters] = useState(false);

  // busca no servidor depois que a pessoa para de digitar
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput), 300);
    return () => clearTimeout(t);
  }, [qInput]);
  useEffect(() => setLimit(PAGE), [q, status, from, to]);

  const { data, isFetching } = useOrders({ status, q, from, to, limit });
  const orders = data?.orders ?? [];

  const guard = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const reopen = (o: Order) => {
    const msg =
      o.status === "paid"
        ? `Reabrir a comanda #${o.number}? O pagamento registrado será desfeito.`
        : `Reabrir a comanda #${o.number}?`;
    if (confirm(msg)) void guard(() => actions.reopen(o.id), `Comanda #${o.number} reaberta`);
  };
  const remove = (o: Order) => {
    if (confirm(`Excluir definitivamente a comanda #${o.number}?`))
      void guard(() => actions.remove(o.id), "Comanda excluída");
  };

  return (
    <AppShell title="Histórico">
      <div className="p-4 lg:p-8 max-w-7xl mx-auto">
        <header className="mb-4 lg:mb-6">
          <h1 className="text-[2rem] lg:text-5xl font-display leading-tight">Histórico</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {data?.total ?? 0} comanda(s) · consumo {formatBRL(data?.sum ?? 0)}
          </p>
        </header>

        <Card className="mb-4 border-0 shadow-[var(--shadow-md)]">
          <CardContent className="p-3 lg:p-4 space-y-2">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9 h-11"
                  placeholder="Buscar nome, quarto, nº ou produto..."
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                />
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 lg:hidden"
                onClick={() => setShowFilters((v) => !v)}
                aria-label="Filtros"
              >
                <Filter className="h-4 w-4" />
              </Button>
            </div>
            <div
              className={`${showFilters ? "grid" : "hidden"} lg:grid grid-cols-1 sm:grid-cols-3 gap-2`}
            >
              <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
                <SelectTrigger className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
                  <SelectItem value="pending">Abertas</SelectItem>
                  <SelectItem value="paid">Pagas</SelectItem>
                  <SelectItem value="cancelled">Canceladas</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="h-11"
                aria-label="De"
              />
              <Input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="h-11"
                aria-label="Até"
              />
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3">
          {data && orders.length === 0 && (
            <Card className="border-dashed">
              <CardContent className="p-10 text-center text-muted-foreground text-sm">
                Nenhuma comanda encontrada.
              </CardContent>
            </Card>
          )}
          {orders.map((o) => {
            const bill = billOf(o, settings.serviceRate);
            // mesclada: o que ela tinha (cópia guardada), não o que sobrou (nada)
            const count = (o.mergedInto ? (o.mergedItems ?? []) : o.items).reduce(
              (n, it) => n + it.qty,
              0,
            );
            return (
              <Card
                key={o.id}
                className="border-0 shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-md)] transition"
              >
                <CardContent className="p-3 lg:p-4">
                  <button
                    type="button"
                    className="w-full flex items-center gap-3 text-left"
                    onClick={() =>
                      navigate({ to: "/comanda/$id", params: { id: o.id }, search: {} })
                    }
                  >
                    <div className="h-12 min-w-12 lg:h-14 lg:min-w-14 px-1.5 rounded-sm border border-primary/25 bg-secondary/60 text-primary flex items-center justify-center font-display text-lg lg:text-xl tabular-nums shrink-0">
                      <span className="text-[0.7em] opacity-60 mr-px">#</span>
                      {o.number}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{o.customerName || "Sem nome"}</div>
                      <div className="text-[11px] lg:text-xs text-muted-foreground truncate">
                        {new Date(
                          o.paidAt && o.status === "paid" ? o.paidAt : o.createdAt,
                        ).toLocaleString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        · {count} {count === 1 ? "item" : "itens"}
                        {o.createdBy ? ` · ${o.createdBy}` : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      {o.mergedInto ? (
                        <>
                          <div className="font-display text-xl lg:text-2xl text-muted-foreground whitespace-nowrap tabular-nums">
                            {formatBRL(o.mergedTotal ?? o.total)}
                          </div>
                          <div className="text-[11px] text-muted-foreground whitespace-nowrap">
                            foi para a #{o.mergedInto.number}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="font-display text-xl lg:text-2xl text-primary whitespace-nowrap tabular-nums">
                            {formatBRL(o.status === "paid" ? bill.total : o.total)}
                          </div>
                          {o.status === "paid" && bill.fee > 0 && (
                            <div className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                              inclui serviço {formatBRL(bill.fee)}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </button>

                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    {o.mergedInto ? (
                      <Badge variant="outline" className="text-muted-foreground bg-muted">
                        <Combine className="h-3 w-3 mr-1" /> Mesclada na #{o.mergedInto.number}
                      </Badge>
                    ) : o.status === "paid" ? (
                      <Badge className="bg-[color:var(--success)] text-[color:var(--success-foreground)] border-0">
                        <CheckCircle2 className="h-3 w-3 mr-1" />{" "}
                        {o.paymentMethod ? PAYMENT_LABELS[o.paymentMethod] : "Paga"}
                      </Badge>
                    ) : o.status === "cancelled" ? (
                      <Badge
                        variant="outline"
                        className="text-muted-foreground border-border bg-muted line-through decoration-1"
                      >
                        Cancelada
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-[color:var(--warning-foreground)] border-[color:var(--warning)] bg-[color:var(--warning)]/15"
                      >
                        <Clock className="h-3 w-3 mr-1" /> Aberta
                      </Badge>
                    )}
                    <div className="flex-1" />
                    {o.status !== "pending" && !o.mergedInto && (
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-10 w-10"
                        onClick={() => reopen(o)}
                        aria-label="Reabrir"
                        title="Reabrir"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </Button>
                    )}
                    {!o.mergedInto && (
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-10 w-10"
                        onClick={() => actions.print(o, { kind: "conferencia" })}
                        aria-label="Imprimir conta"
                        title="Imprimir conta"
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => remove(o)}
                      className="h-10 w-10"
                      aria-label="Excluir"
                      title="Excluir"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {data && orders.length < data.total && (
            <Button
              variant="outline"
              className="w-full h-11"
              onClick={() => setLimit((l) => l + PAGE)}
              disabled={isFetching}
            >
              {isFetching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                `Carregar mais (${data.total - orders.length} restantes)`
              )}
            </Button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
