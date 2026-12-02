import type { OrderItem, Product } from "./types";
import { uid } from "./format";

// Extrai itens como "2x prato feito", "3x Refrigerante lata", "1 - Marmitex 22"
export function parseWhatsappText(text: string, products: Product[]): OrderItem[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  const items: OrderItem[] = [];
  const re = /(\d+)\s*[x×\-:]\s*([^\n,;]+?)(?:\s*[-=R$]+\s*(\d+(?:[.,]\d+)?))?$/i;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(re);
    if (!m) continue;
    const qty = parseInt(m[1], 10);
    const desc = m[2].trim();
    const explicitPrice = m[3] ? parseFloat(m[3].replace(",", ".")) : undefined;

    // tenta achar produto conhecido
    const lowered = desc.toLowerCase();
    const product =
      products.find((p) => lowered.includes(p.name.toLowerCase())) ||
      products.find((p) => {
        const num = p.name.match(/\d+/)?.[0];
        return num && lowered.includes(num);
      });

    const unitPrice = explicitPrice ?? product?.price ?? 0;
    if (qty <= 0) continue;
    items.push({
      id: uid(),
      productId: product?.id,
      name: product?.name ?? desc,
      qty,
      unitPrice,
    });
  }
  return items;
}
