export const formatBRL = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const round2 = (v: number) => Math.round(v * 100) / 100;
export const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** maior peso aceito num lançamento (kg) */
export const MAX_WEIGHT_KG = 50;

/** Peso com 3 casas: "0,452 kg" (ou "0.452 kg" em inglês). */
export function formatKg(kg: number, en = false): string {
  const n = kg.toLocaleString(en ? "en-US" : "pt-BR", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  return `${n} kg`;
}

/**
 * Valor de um item pesado: peso × preço do kg, arredondado em centavos.
 * A conta é feita em gramas × centavos (inteiros) para que o meio centavo
 * arredonde sempre para cima, sem erro de ponto flutuante (0,25 × 69,90 = 17,48).
 */
export function weighedPrice(kg: number, perKg: number): number {
  const grams = Math.round(kg * 1000);
  const cents = Math.round(perKg * 100);
  return Math.round((grams * cents) / 1000) / 100;
}

/**
 * Lê o peso digitado e devolve em kg (NaN se não der para entender):
 * - com vírgula ou ponto é kg, como mostra a balança: "0,452", "1.2"
 * - só números é em gramas: "452"
 * - aceita a unidade escrita: "452g", "0,452 kg"
 */
export function parseWeight(input: string): number {
  const s = input.trim().toLowerCase().replace(/\s+/g, "");
  const m = /^(\d+(?:[.,]\d+)?|[.,]\d+)(kg|g)?$/.exec(s);
  if (!m) return NaN;
  const n = parseFloat(m[1].replace(",", "."));
  const grams = m[2] === "g" || (!m[2] && !/[.,]/.test(m[1]));
  const kg = round3(grams ? n / 1000 : n);
  return kg > 0 && kg <= MAX_WEIGHT_KG ? kg : NaN;
}

/** Data local no formato YYYY-MM-DD (sem converter para UTC). */
export function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Mês local no formato YYYY-MM. */
export function monthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Minúsculas e sem acentos — usado em buscas. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Gera um id único. Não usa crypto.randomUUID() porque ele só existe em
 * "secure context" (https/localhost) — e os celulares acessam o servidor
 * por http://192.168.x.x, onde ele não está disponível.
 */
export function uid(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
