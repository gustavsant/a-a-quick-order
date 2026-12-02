/**
 * Migração da versão antiga (hospedada), que guardava tudo no localStorage do
 * navegador. Como o site novo roda em outro endereço, ele não enxerga aqueles
 * dados: o usuário roda um pequeno código no site antigo, que baixa um arquivo,
 * e importa esse arquivo aqui.
 */
import { uid } from "./format";
import { prepareLogo } from "./logo";
import type { LogoRaster, Order, OrderItem, Product, Settings } from "./types";

const EXPORT_CODE = `(function(){var o=localStorage.getItem("acai.orders.v1"),s=localStorage.getItem("acai.settings.v1");if(!o&&!s){alert("Nenhum dado do sistema antigo encontrado neste navegador. Abra o site antigo (no mesmo navegador onde as comandas foram feitas) e tente de novo.");return}var d={app:"quick-order-legacy",source:location.host,exportedAt:new Date().toISOString(),orders:JSON.parse(o||"[]"),settings:JSON.parse(s||"null")};var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:"application/json"}));a.download="quick-order-versao-antiga.json";document.body.appendChild(a);a.click();a.remove();alert("Pronto! Arquivo baixado com "+d.orders.length+" comandas. Agora importe ele no sistema novo.")})();`;

/** Código para colar no console (F12) do site antigo. */
export const LEGACY_EXPORT_SNIPPET = EXPORT_CODE;

/** O mesmo código como favorito (bookmarklet). */
export const LEGACY_BOOKMARKLET = `javascript:${encodeURIComponent(EXPORT_CODE)}`;

interface LegacyItem {
  id?: string;
  sizeId?: string;
  name?: string;
  qty?: number;
  unitPrice?: number;
  notes?: string;
}

interface LegacyOrder extends Omit<Partial<Order>, "items"> {
  items?: LegacyItem[];
}

interface LegacySettings {
  storeName?: string;
  logoDataUrl?: string;
  footerText?: string;
  nextOrderNumber?: number;
  sizes?: { id?: string; name?: string; price?: number; custom?: boolean }[];
}

export interface LegacyExport {
  app?: string;
  orders?: LegacyOrder[];
  settings?: LegacySettings | null;
}

/** Reconhece o arquivo gerado pelo código acima (ou um JSON equivalente). */
export function isLegacyExport(data: unknown): data is LegacyExport {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  if (d.app === "quick-order-legacy") return true;
  const s = d.settings as Record<string, unknown> | null | undefined;
  return d.app === undefined && Array.isArray(d.orders) && (!s || Array.isArray(s.sizes));
}

export function summarizeLegacy(data: LegacyExport) {
  return {
    orders: data.orders?.length ?? 0,
    products: data.settings?.sizes?.length ?? 0,
    storeName: data.settings?.storeName?.trim() || undefined,
  };
}

const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/**
 * Converte para o formato de backup do sistema novo. Mantém a cor e a
 * impressora já configuradas aqui; nome, rodapé, logo e produtos vêm da versão
 * antiga.
 */
export async function convertLegacy(data: LegacyExport, current: Settings) {
  const s = data.settings ?? undefined;

  const products: Product[] = s?.sizes?.length
    ? s.sizes
        .filter((z) => z?.name?.trim())
        .map((z) => ({
          id: z.id || uid(),
          name: z.name!.trim().slice(0, 120),
          price: Math.max(0, num(z.price)),
          ...(z.custom ? { custom: true } : {}),
        }))
    : current.products;

  const orders: Order[] = (data.orders ?? [])
    .filter((o) => o && o.id && Array.isArray(o.items) && o.createdAt)
    .map((o) => {
      const items: OrderItem[] = o.items!.map((it) => ({
        id: it.id || uid(),
        ...(it.sizeId ? { productId: it.sizeId } : {}),
        name: String(it.name ?? "Item"),
        qty: Math.max(1, num(it.qty, 1)),
        unitPrice: Math.max(0, num(it.unitPrice)),
        ...(it.notes ? { notes: it.notes } : {}),
      }));
      const total =
        num(o.total, NaN) >= 0
          ? num(o.total)
          : items.reduce((sum, it) => sum + it.qty * it.unitPrice, 0);
      return {
        id: o.id!,
        number: num(o.number, 0),
        customerName: o.customerName,
        whatsappText: o.whatsappText,
        items,
        notes: o.notes,
        total,
        status: o.status === "paid" || o.status === "cancelled" ? o.status : "pending",
        paymentMethod: o.paymentMethod,
        createdAt: o.createdAt!,
        updatedAt: o.paidAt ?? o.createdAt!,
        paidAt: o.paidAt,
        createdBy: "Versão anterior",
      } satisfies Order;
    });

  let logo: string | null = null;
  let logoRaster: LogoRaster | null = null;
  if (s?.logoDataUrl?.startsWith("data:image/")) {
    try {
      const blob = await (await fetch(s.logoDataUrl)).blob();
      const r = await prepareLogo(new File([blob], "logo", { type: blob.type }));
      logo = r.dataUrl;
      logoRaster = r.raster;
    } catch {
      /* logo ilegível: mantém o atual */
    }
  }

  return {
    app: "quick-order" as const,
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    settings: {
      storeName: s?.storeName?.trim().slice(0, 80) || current.storeName,
      footerText: (s?.footerText ?? current.footerText ?? "").slice(0, 300),
      themeHue: current.themeHue,
      products,
      printer: current.printer,
      setupDone: true,
    },
    orderCounter: Math.max(1, num(s?.nextOrderNumber, 1)),
    logo,
    logoRaster,
    orders,
  };
}
