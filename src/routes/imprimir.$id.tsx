import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { Receipt } from "@/components/Receipt";
import { Button } from "@/components/ui/button";
import { useOrder, useSettings } from "@/lib/queries";

/**
 * Impressão pela janela do navegador — usada quando não há impressora
 * configurada no servidor (Configurações → Impressora).
 */
export const Route = createFileRoute("/imprimir/$id")({
  component: ImprimirPage,
});

function ImprimirPage() {
  const { id } = Route.useParams();
  const { data: order, isError } = useOrder(id);
  const settings = useSettings();
  const navigate = useNavigate();
  const printedRef = useRef(false);

  useEffect(() => {
    if (!order || printedRef.current) return;
    printedRef.current = true;
    document.title = `Comanda #${order.number}`;
    const t = setTimeout(() => window.print(), 350);
    return () => clearTimeout(t);
  }, [order]);

  if (!order) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        {isError ? (
          <div className="text-center">
            <p className="text-muted-foreground">Comanda não encontrada.</p>
            <Button asChild className="mt-4">
              <Link to="/">Voltar</Link>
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
          onClick={() => navigate({ to: order.status === "pending" ? "/abertas" : "/historico" })}
        >
          <ArrowLeft className="h-4 w-4 mr-1" /> Voltar
        </Button>
        <Button
          onClick={() => window.print()}
          className="bg-gradient-to-r from-[var(--primary)] to-[var(--primary-glow)] text-primary-foreground"
        >
          <Printer className="h-4 w-4 mr-1" /> Imprimir novamente
        </Button>
      </div>
      <p className="no-print max-w-md mx-auto mb-4 text-xs text-muted-foreground text-center">
        Dica: configure a impressora em Configurações → Impressora para imprimir direto, sem esta
        janela.
      </p>
      <div className="max-w-md mx-auto bg-white shadow-[var(--shadow-lg)] rounded-xl p-4 overflow-x-auto">
        <Receipt order={order} settings={settings} />
      </div>
    </div>
  );
}
