/**
 * Regras do cardápio digital (a página pública /cardapio), usadas tanto pelo
 * servidor (que monta a página) quanto pelas Configurações (prévia e QR code).
 */
import { normalizeText } from "./format";
import type { DigitalMenu, Product } from "./types";

/** Aparece no cardápio digital? Itens de preço livre e os ocultados ficam de fora. */
export function onDigitalMenu(p: Product): boolean {
  return !p.custom && !p.menuHidden && !!p.name.trim();
}

/**
 * Categorias que aparecem no cardápio digital, na ordem escolhida nas
 * Configurações; as que ainda não foram ordenadas vão no fim, na ordem dos
 * produtos. "" = produtos sem categoria.
 */
export function menuCategories(products: Product[], order: string[]): string[] {
  const seen: string[] = [];
  for (const p of products) {
    if (!onDigitalMenu(p)) continue;
    const c = p.category?.trim() ?? "";
    if (!seen.includes(c)) seen.push(c);
  }
  const rank = (c: string) => {
    const i = order.indexOf(c);
    return i === -1 ? order.length + seen.indexOf(c) : i;
  };
  return [...seen].sort((a, b) => rank(a) - rank(b));
}

/** Tradução das categorias mais comuns (o restaurante pode trocar nas Configurações). */
const CATEGORY_EN: Record<string, string> = {
  entrada: "Starters",
  entradas: "Starters",
  petiscos: "Bar snacks",
  porcao: "Sharing plates",
  porcoes: "Sharing plates",
  prato: "Mains",
  pratos: "Mains",
  "prato principal": "Main courses",
  "pratos principais": "Main courses",
  "pratos executivos": "Set meals",
  executivos: "Set meals",
  "pratos do dia": "Daily specials",
  lanches: "Sandwiches",
  sanduiches: "Sandwiches",
  hamburgueres: "Burgers",
  burgers: "Burgers",
  pizzas: "Pizzas",
  massas: "Pasta",
  saladas: "Salads",
  sopas: "Soups",
  caldos: "Broths",
  carnes: "Meat",
  peixes: "Fish",
  "frutos do mar": "Seafood",
  aves: "Poultry",
  frangos: "Chicken",
  "self service": "Buffet (by weight)",
  "self-service": "Buffet (by weight)",
  buffet: "Buffet",
  "comida por quilo": "Buffet (by weight)",
  acompanhamentos: "Sides",
  guarnicoes: "Sides",
  sobremesas: "Desserts",
  doces: "Sweets",
  bebidas: "Drinks",
  "bebidas sem alcool": "Soft drinks",
  refrigerantes: "Soft drinks",
  sucos: "Juices",
  aguas: "Water",
  cervejas: "Beers",
  vinhos: "Wines",
  drinks: "Cocktails",
  coqueteis: "Cocktails",
  caipirinhas: "Caipirinhas",
  destilados: "Spirits",
  doses: "Spirits",
  cafes: "Coffee",
  cafeteria: "Coffee",
  "cafe da manha": "Breakfast",
  infantil: "Kids",
  "menu infantil": "Kids menu",
  kids: "Kids",
  vegetarianos: "Vegetarian",
  veganos: "Vegan",
  outros: "Other",
  diversos: "Other",
};

export function guessCategoryEn(name: string): string | undefined {
  return CATEGORY_EN[normalizeText(name)];
}

/** Nome da categoria em inglês: o que o restaurante escreveu ou a tradução comum. */
export function categoryEn(name: string, menu: Pick<DigitalMenu, "categoriesEn">) {
  if (!name) return "Other";
  return menu.categoriesEn[name]?.trim() || guessCategoryEn(name);
}

/** Texto do QR code que conecta o celular no Wi-Fi sozinho (padrão dos celulares). */
export function wifiQrText(ssid: string, password?: string): string {
  const esc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
  return password
    ? `WIFI:T:WPA;S:${esc(ssid)};P:${esc(password)};;`
    : `WIFI:T:nopass;S:${esc(ssid)};;`;
}

/** "Pousada Vale Azul" → "pousada-vale-azul" (nome de arquivo). */
export function slugify(s: string): string {
  return (
    normalizeText(s)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "cardapio"
  );
}

/** Endereço da internet aceito: https://… (ou http://), sem espaços. */
export function cleanPublicUrl(u: string | undefined): string | undefined {
  const t = u?.trim();
  if (!t) return undefined;
  const withScheme = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname.includes(".")) return undefined;
    return url.href.replace(/\/$/, "");
  } catch {
    return undefined;
  }
}
