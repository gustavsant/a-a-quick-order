import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "./api";
import type {
  AdminStatus,
  BillLang,
  DeviceInfo,
  Insights,
  KitchenTicket,
  Order,
  OrderItem,
  OrdersPage,
  OrderStatus,
  PaymentMethod,
  ServerInfo,
  Settings,
  SettingsPatch,
  Stats,
  TipsGroup,
  TipsReport,
} from "./types";
import { printKey, trackPrint } from "./sync";
import { useAskBillLanguage } from "@/components/PrintLanguage";

export interface Bootstrap {
  instanceId: string;
  authRequired: boolean;
  authorized: boolean;
  isServer: boolean;
  storeName: string;
  logoVersion: number;
  themeHue: number;
}

export interface OrderFilter {
  status?: OrderStatus | "all";
  q?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export function useBootstrap() {
  return useQuery({
    queryKey: ["bootstrap"],
    // sem resposta em 8 s, mostra o aviso de conexão em vez de girar para sempre
    queryFn: () => api<Bootstrap>("/api/bootstrap", { timeout: 8000 }),
    staleTime: Infinity,
    retry: true,
    retryDelay: 2000,
  });
}

/** Configurações do restaurante. Só é usado depois que o app já carregou (ver Gate). */
export function useSettings(): Settings {
  const { data } = useSettingsQuery();
  return data as Settings;
}

export function useSettingsQuery() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => api<Settings>("/api/settings", { timeout: 15000 }),
    staleTime: Infinity,
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useCallback(
    async (patch: SettingsPatch) => {
      const s = await api<Settings>("/api/settings", { method: "PUT", body: patch });
      qc.setQueryData(["settings"], s);
      return s;
    },
    [qc],
  );
}

export function useOrders(filter: OrderFilter) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filter))
    if (v !== undefined && v !== "") params.set(k, String(v));
  return useQuery({
    queryKey: ["orders", filter],
    queryFn: () => api<OrdersPage>(`/api/orders?${params}`),
    placeholderData: keepPreviousData,
  });
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: ["order", id],
    queryFn: () => api<Order>(`/api/orders/${id}`),
    enabled: !!id,
  });
}

/** Senha do administrador: existe? Está liberada neste aparelho? (confere sempre que abre a tela) */
export function useAdmin() {
  return useQuery({
    queryKey: ["admin"],
    queryFn: () => api<AdminStatus>("/api/admin"),
    staleTime: 0,
  });
}

export function useStats(from: string, to: string) {
  return useQuery({
    queryKey: ["stats", from, to],
    queryFn: () => api<Stats>(`/api/stats?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
  });
}

/** Insights de vendas por produto num período; atualiza junto com as estatísticas. */
export function useInsights(from: string, to: string) {
  return useQuery({
    queryKey: ["stats", "insights", from, to],
    queryFn: () => api<Insights>(`/api/insights?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
  });
}

/** Gorjetas entre duas datas (YYYY-MM-DD), por dia, semana ou mês; atualiza junto com as estatísticas. */
export function useTips(from: string, to: string, group: TipsGroup) {
  return useQuery({
    queryKey: ["stats", "tips", from, to, group],
    queryFn: () => api<TipsReport>(`/api/tips?from=${from}&to=${to}&group=${group}`),
    placeholderData: keepPreviousData,
  });
}

export function useServerInfo() {
  return useQuery({
    queryKey: ["server-info"],
    queryFn: () => api<ServerInfo>("/api/server-info"),
    staleTime: 60_000,
  });
}

export function useDevicesQuery() {
  return useQuery({ queryKey: ["devices"], queryFn: () => api<DeviceInfo[]>("/api/devices") });
}

export interface NewOrder {
  id: string;
  customerName?: string;
  notes?: string;
  items: OrderItem[];
}

export interface ItemPatch {
  qty?: number;
  notes?: string | null;
  unitPrice?: number;
  /** item pesado: novo peso em kg (o servidor recalcula o valor) */
  weightKg?: number;
}

type ChangeResponse = { order: Order; ticket?: KitchenTicket; printQueued: boolean };

/** Ações sobre comandas. Os outros aparelhos são avisados pelo servidor. */
export function useOrderActions() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const settings = useSettings();
  const printerReady = settings.printer.type !== "none";

  const refresh = useCallback(
    (order?: Order) => {
      if (order) qc.setQueryData(["order", order.id], order);
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["stats"] });
    },
    [qc],
  );

  const askLanguage = useAskBillLanguage();

  const browserPrint = useCallback(
    (
      id: string,
      search: { tipo: "pedido" | "conferencia"; n?: number; taxa?: number; lang?: "en" },
    ) => navigate({ to: "/imprimir/$id", params: { id }, search }),
    [navigate],
  );

  /** Depois de lançar/alterar: acompanha a impressão do pedido da cozinha. */
  const afterChange = useCallback(
    (r: ChangeResponse, since: number) => {
      refresh(r.order);
      /** true quando foi para a tela de impressão do navegador */
      let navigated = false;
      if (r.ticket) {
        const label = `pedido ${r.ticket.n} da comanda #${r.order.number}`;
        if (r.printQueued) trackPrint(printKey(r.order.id, "pedido", r.ticket.n), label, since);
        else if (!printerReady) {
          void browserPrint(r.order.id, { tipo: "pedido", n: r.ticket.n });
          navigated = true;
        } else
          toast.info(`Pedido ${r.ticket.n} registrado`, { description: "Imprima pela comanda." });
      }
      return { ...r, navigated };
    },
    [refresh, printerReady, browserPrint],
  );

  const call = useCallback(
    async (path: string, method: string, body?: unknown) => {
      const since = Date.now();
      return afterChange(await api<ChangeResponse>(path, { method, body }), since);
    },
    [afterChange],
  );

  const simple = useCallback(
    async (path: string, method: string, body?: unknown) => {
      const r = await api<{ order: Order }>(path, { method, body });
      refresh(r.order);
      return r.order;
    },
    [refresh],
  );

  /**
   * Imprime a conferência ou um pedido da cozinha (direto ou pelo navegador).
   * A conferência sempre pergunta o idioma (português ou inglês) antes.
   */
  const print = useCallback(
    async (
      order: Pick<Order, "id" | "number">,
      what:
        | { kind: "conferencia"; serviceRate?: number; lang?: BillLang }
        | { kind: "pedido"; ticket: number },
    ) => {
      if (what.kind === "conferencia" && !what.lang) {
        const lang = await askLanguage(`Comanda #${order.number}`);
        if (!lang) return; // desistiu
        what = { ...what, lang };
      }
      const search =
        what.kind === "pedido"
          ? { tipo: "pedido" as const, n: what.ticket }
          : {
              tipo: "conferencia" as const,
              taxa: what.serviceRate,
              ...(what.lang === "en" ? { lang: "en" as const } : {}),
            };
      if (!printerReady) return browserPrint(order.id, search);
      const key =
        what.kind === "pedido"
          ? printKey(order.id, "pedido", what.ticket)
          : printKey(order.id, "conferencia");
      const label =
        what.kind === "pedido"
          ? `pedido ${what.ticket} da comanda #${order.number}`
          : `conferência da comanda #${order.number}${what.lang === "en" ? " (inglês)" : ""}`;
      trackPrint(key, label);
      try {
        await api(`/api/orders/${order.id}/print`, { method: "POST", body: what });
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          toast.dismiss(`print-${key}`);
          browserPrint(order.id, search);
        } else if (!(e instanceof ApiError && e.status === 502)) {
          // 502 = erro da impressora: o aviso chega pelo evento "print"
          toast.error(errorMessage(e), { id: `print-${key}` });
        }
      }
    },
    [printerReady, browserPrint, askLanguage],
  );

  return {
    printerReady,
    print,
    /** abre uma comanda (pode ser vazia) */
    open: (input: NewOrder) => call("/api/orders", "POST", input),
    addItems: (id: string, items: OrderItem[]) =>
      call(`/api/orders/${id}/items`, "POST", { items }),
    updateItem: (id: string, itemId: string, patch: ItemPatch) =>
      call(`/api/orders/${id}/items/${itemId}`, "PATCH", patch),
    removeItem: (id: string, itemId: string) => call(`/api/orders/${id}/items/${itemId}`, "DELETE"),
    updateInfo: (id: string, patch: { customerName?: string | null; notes?: string | null }) =>
      simple(`/api/orders/${id}`, "PATCH", patch),
    close: (id: string, paymentMethod: PaymentMethod, serviceRate: number) =>
      simple(`/api/orders/${id}/close`, "POST", { paymentMethod, serviceRate }),
    cancel: (id: string) => simple(`/api/orders/${id}/cancel`, "POST"),
    /** junta `sourceId` em `targetId`: os itens vão para o destino e a origem é encerrada */
    merge: async (sourceId: string, targetId: string) => {
      let r: { source: Order; target: Order };
      try {
        r = await api<{ source: Order; target: Order }>(`/api/orders/${sourceId}/merge`, {
          method: "POST",
          body: { into: targetId },
        });
      } catch (e) {
        // pedido repetido (a resposta anterior se perdeu): a mescla já foi feita
        const cur = e instanceof ApiError ? (e.data as { current?: Order })?.current : undefined;
        if (cur?.mergedInto?.id !== targetId) throw e;
        r = { source: cur, target: await api<Order>(`/api/orders/${targetId}`) };
      }
      qc.setQueryData(["order", r.target.id], r.target);
      refresh(r.source);
      return r;
    },
    reopen: (id: string) => simple(`/api/orders/${id}/reopen`, "POST"),
    /** marca se o cliente pagou a taxa de serviço (0 = não pagou) em contas já pagas */
    markService: async (ids: string[], serviceRate: number) => {
      const r = await api<{ orders: Order[] }>("/api/tips/mark", {
        method: "POST",
        body: { ids, serviceRate },
      });
      for (const o of r.orders) qc.setQueryData(["order", o.id], o);
      refresh();
      return r.orders;
    },
    remove: async (id: string) => {
      await api(`/api/orders/${id}`, { method: "DELETE" });
      qc.removeQueries({ queryKey: ["order", id] });
      refresh();
    },
  };
}
