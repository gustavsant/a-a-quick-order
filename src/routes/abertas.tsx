import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChefHat, ChevronRight, Combine, Inbox, Plus, ReceiptText, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MergeDialog } from "@/components/order/MergeDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatBRL } from "@/lib/format";
import { useOrderActions, useOrders, useSettings } from "@/lib/queries";
import { billOf } from "@/lib/types";

export const Route = createFileRoute("/abertas")({
  component: Abertas,
});

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** As contas em aberto dos hóspedes/mesas. Tocar abre a comanda. */
function Abertas() {
  const settings = useSettings();
  const { data, isPending } = useOrders({ status: "pending", limit: 500 });
  const { print } = useOrderActions();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [mergeOpen, setMergeOpen] = useState(false);

  const all = useMemo(() => data?.orders ?? [], [data]);
  const open = useMemo(() => {
    const t = norm(q.trim());
    if (!t) return all;
    return all.filter(
      (o) => String(o.number) === t.replace("#", "") || norm(o.customerName ?? "").includes(t),
    );
  }, [all, q]);
  const totalAberto = data?.sum ?? 0;

  const goto = (id: string, lancar?: boolean) =>
    navigate({ to: "/comanda/$id", params: { id }, search: lancar ? { lancar: true } : {} });

  return (
    <AppShell title="Abertas">
      <div className="p-4 lg:p-8 max-w-5xl mx-auto pb-24 lg:pb-8">
        <header className="mb-4 lg:mb-6 flex flex-wrap items-end justify-between gap-3">
          <div className="flex-1 basis-40 min-w-0">
            <h1 className="text-[2rem] lg:text-5xl font-display leading-tight">Comandas Abertas</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {all.length} {all.length === 1 ? "conta aberta" : "contas abertas"} · consumo{" "}
              <span className="text-primary font-semibold">{formatBRL(totalAberto)}</span>
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            {all.length >= 2 && (
              <Button variant="outline" onClick={() => setMergeOpen(true)}>
                <Combine className="h-4 w-4" /> Mesclar
              </Button>
            )}
            <Button asChild>
              <Link to="/">
                <Plus className="h-4 w-4" /> Nova
              </Link>
            </Button>
          </div>
        </header>
        <MergeDialog open={mergeOpen} onOpenChange={setMergeOpen} />

        {all.length > 6 && (
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9 h-11"
              placeholder="Buscar quarto, nome ou nº da comanda..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        )}

        {!isPending && all.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="p-10 text-center">
              <Inbox className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
              <p className="text-muted-foreground text-sm">Nenhuma comanda aberta.</p>
              <Button asChild className="mt-4" variant="outline">
                <Link to="/">Abrir comanda</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {open.map((o) => {
              const bill = billOf(o, settings.serviceRate);
              const count = o.items.reduce((n, it) => n + it.qty, 0);
              const lastAt = o.items.reduce(
                (m, it) => ((it.addedAt ?? "") > m ? (it.addedAt ?? "") : m),
                o.createdAt,
              );
              return (
                <Card
                  key={o.id}
                  className="border-0 shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-md)] transition animate-in fade-in"
                >
                  <CardContent className="p-0">
                    <button
                      type="button"
                      onClick={() => goto(o.id)}
                      className="w-full flex items-center gap-3 text-left p-3 lg:p-4"
                    >
                      <div className="h-12 min-w-12 lg:h-14 lg:min-w-14 px-1.5 rounded-sm border border-primary/25 bg-secondary/60 text-primary flex items-center justify-center font-display text-lg lg:text-xl tabular-nums shrink-0">
                        <span className="text-[0.7em] opacity-60 mr-px">#</span>
                        {o.number}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">{o.customerName || "Sem nome"}</div>
                        <div className="text-[11px] lg:text-xs text-muted-foreground truncate">
                          {count} {count === 1 ? "item" : "itens"}
                          {o.tickets?.length ? (
                            <>
                              {" "}
                              · <ChefHat className="inline h-3 w-3 -mt-0.5" /> {o.tickets.length}
                            </>
                          ) : null}{" "}
                          · últ.{" "}
                          {new Date(lastAt).toLocaleString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-display text-xl lg:text-2xl text-primary whitespace-nowrap tabular-nums">
                          {formatBRL(bill.subtotal)}
                        </div>
                        {bill.rate > 0 && bill.subtotal > 0 && (
                          <div className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                            c/ serviço {formatBRL(bill.total)}
                          </div>
                        )}
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    </button>
                    <div className="grid grid-cols-2 border-t border-border">
                      <button
                        type="button"
                        onClick={() => goto(o.id, true)}
                        className="h-11 flex items-center justify-center gap-2 text-xs uppercase tracking-[0.12em] font-medium text-primary hover:bg-muted/60 transition-colors"
                      >
                        <Plus className="h-4 w-4" /> Lançar
                      </button>
                      <button
                        type="button"
                        onClick={() => print(o, { kind: "conferencia" })}
                        className="h-11 flex items-center justify-center gap-2 text-xs uppercase tracking-[0.12em] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors border-l border-border"
                      >
                        <ReceiptText className="h-4 w-4" /> Conferência
                      </button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {q && open.length === 0 && (
              <p className="text-sm text-muted-foreground p-4">Nenhuma comanda com “{q}”.</p>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
