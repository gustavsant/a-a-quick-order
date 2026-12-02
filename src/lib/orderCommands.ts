import { toast } from "sonner";
import { errorMessage } from "./api";
import { useOrderActions } from "./queries";
import { PAYMENT_LABELS, type Order, type PaymentMethod } from "./types";

/** Ações rápidas sobre uma comanda, com confirmação e aviso de resultado. */
export function useOrderCommands() {
  const { update, remove, print } = useOrderActions();
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return {
    print,
    markPaid: (o: Order, m: PaymentMethod) =>
      run(
        () => update(o.id, { status: "paid", paymentMethod: m }),
        `Comanda #${o.number} paga (${PAYMENT_LABELS[m]})`,
      ),
    cancel: (o: Order) =>
      confirm(`Cancelar a comanda #${o.number}? Ela ficará marcada como cancelada.`) &&
      run(() => update(o.id, { status: "cancelled" }), "Comanda cancelada"),
    reopen: (o: Order) =>
      run(() => update(o.id, { status: "pending" }), `Comanda #${o.number} reaberta`),
    remove: (o: Order) =>
      confirm(`Excluir definitivamente a comanda #${o.number}?`) &&
      run(() => remove(o.id), "Comanda excluída"),
  };
}
