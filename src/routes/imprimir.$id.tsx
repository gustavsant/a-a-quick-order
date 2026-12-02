import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { BillPreview, TicketPreview } from "@/components/Receipt";
import { Button } from "@/components/ui/button";
import { useOrder, useSettings } from "@/lib/queries";

type Search = { tipo?: "pedido" | "conferencia"; n?: number; taxa?: number; lang?: "en" };

/**
 * Impressão pela janela do navegador — usada quando não há impressora
 * configurada no servidor (Configurações → Impressora).
 *   ?tipo=pedido&n=2         → pedido nº 2 da cozinha
 *   ?tipo=conferencia&taxa=0 → conferência (taxa opcional)
 *   &lang=en                 → conferência em inglês
 */
export const Route = createFileRoute("/imprimir/$id")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const num = (v: unknown) => {
      const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
      return Number.isFinite(n) ? n : undefined;
    };
    return {
      tipo: s.tipo === "pedido" ? "pedido" : "conferencia",
      n: num(s.n),
      taxa: num(s.taxa),
      ...(s.lang === "en" ? { lang: "en" as const } : {}),
    };
  },
  component: ImprimirPage,
});

function ImprimirPage() {
  const { id } = Route.useParams();
  const { tipo, n, taxa, lang } = Route.useSearch();
  const { data: order, isError } = useOrder(id);
  const settings = useSettings();
  const navigate = useNavigate();
  const printedRef = useRef(false);

  const ticket =
    tipo === "pedido" && order?.tickets?.length
      ? (order.tickets.find((t) => t.n === n) ?? order.tickets[order.tickets.length - 1])
      : undefined;

  useEffect(() => {
    if (!order || printedRef.current) return;
    if (tipo === "pedido" && !ticket) return;
    printedRef.current = true;
    document.title =
      tipo === "pedido"
        ? `Pedido ${ticket?.n} · Comanda #${order.number}`
        : `Conferência #${order.number}`;
    const t = setTimeout(() => window.print(), 350);
    return () => clearTimeout(t);
  }, [order, tipo, ticket]);

  if (!order) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        {isError ? (
          <div className="text-center">
            <p className="text-muted-foreground">Comanda não encontrada.</p>
            <Button asChild className="mt-4">
              <Link to="/abertas">Voltar</Link>
            </Button>
          </div>
        ) : (
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/40 p-4 sm:p-8">
      <div className="no-print max-w-md mx-auto mb-6 flex items-center justify-between gap-2">
        <Button
          variant="outline"
          onClick={() =>
            navigate({ to: "/comanda/$id", params: { id: order.id }, search: {}, replace: true })
          }
        >
          <ArrowLeft className="h-4 w-4" /> Voltar à comanda
        </Button>
        <Button onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Imprimir
        </Button>
      </div>
      <p className="no-print max-w-md mx-auto mb-4 text-xs text-muted-foreground text-center">
        Dica: configure a impressora em Configurações → Impressora para imprimir direto, sem esta
        janela.
      </p>
      <div className="max-w-md mx-auto bg-white shadow-[var(--shadow-lg)] rounded-sm p-4 overflow-x-auto">
        {tipo === "pedido" ? (
          ticket ? (
            <TicketPreview order={order} ticket={ticket} settings={settings} />
          ) : (
            <p className="text-sm text-muted-foreground text-center py-6">
              Esta comanda não tem pedidos para a cozinha.
            </p>
          )
        ) : (
          <BillPreview order={order} settings={settings} serviceRate={taxa} lang={lang} />
        )}
      </div>
    </div>
  );
}
