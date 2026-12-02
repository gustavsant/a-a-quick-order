import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "./api";
import type {
  DeviceInfo,
  Order,
  OrderItem,
  OrdersPage,
  OrderStatus,
  PaymentMethod,
  ServerInfo,
  Settings,
  SettingsPatch,
  Stats,
} from "./types";
import { trackPrint } from "./sync";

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
    queryFn: () => api<Bootstrap>("/api/bootstrap"),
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
    queryFn: () => api<Settings>("/api/settings"),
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

export function useStats(from: string, to: string) {
  return useQuery({
    queryKey: ["stats", from, to],
    queryFn: () => api<Stats>(`/api/stats?from=${from}&to=${to}`),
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
  id?: string;
  customerName?: string;
  whatsappText?: string;
  items: OrderItem[];
  notes?: string;
  paymentMethod?: PaymentMethod;
  paid?: boolean;
  print?: boolean;
}

export interface OrderUpdate {
  customerName?: string | null;
  whatsappText?: string | null;
  items?: OrderItem[];
  notes?: string | null;
  status?: OrderStatus;
  paymentMethod?: PaymentMethod | null;
  expectedUpdatedAt?: string;
  print?: boolean;
}

type SaveResult = { order: Order; printQueued: boolean };

/** Ações sobre comandas. Os outros dispositivos são avisados pelo servidor. */
export function useOrderActions() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const settings = useSettings();

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["orders"] });
    void qc.invalidateQueries({ queryKey: ["order"] });
    void qc.invalidateQueries({ queryKey: ["stats"] });
  }, [qc]);

  const printerReady = settings.printer.type !== "none";

  /** Impressora direta se configurada; senão, janela de impressão do navegador. */
  const print = useCallback(
    async (order: Pick<Order, "id" | "number">) => {
      if (!printerReady) {
        navigate({ to: "/imprimir/$id", params: { id: order.id } });
        return;
      }
      trackPrint(order.id, order.number);
      try {
        await api(`/api/orders/${order.id}/print`, { method: "POST" });
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          toast.dismiss(`print-${order.id}`);
          navigate({ to: "/imprimir/$id", params: { id: order.id } });
        } else if (e instanceof ApiError && e.status === 502) {
          // erro da impressora: o aviso chega pelo evento "print"
        } else {
          toast.error(errorMessage(e), { id: `print-${order.id}` });
        }
      }
    },
    [printerReady, navigate],
  );

  const afterSave = useCallback(
    (r: SaveResult, wantPrint: boolean, since: number) => {
      refresh();
      if (r.printQueued) trackPrint(r.order.id, r.order.number, since);
      else if (wantPrint) navigate({ to: "/imprimir/$id", params: { id: r.order.id } });
    },
    [refresh, navigate],
  );

  const create = useCallback(
    async (input: NewOrder) => {
      const since = Date.now();
      const r = await api<SaveResult>("/api/orders", { method: "POST", body: input });
      afterSave(r, !!input.print, since);
      return r.order;
    },
    [afterSave],
  );

  const update = useCallback(
    async (id: string, patch: OrderUpdate) => {
      const since = Date.now();
      const r = await api<SaveResult>(`/api/orders/${id}`, { method: "PATCH", body: patch });
      afterSave(r, !!patch.print, since);
      return r.order;
    },
    [afterSave],
  );

  const remove = useCallback(
    async (id: string) => {
      await api(`/api/orders/${id}`, { method: "DELETE" });
      refresh();
    },
    [refresh],
  );

  return { create, update, remove, print, printerReady };
}
