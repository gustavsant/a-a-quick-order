/** Aplica a identidade do restaurante (cor, nome, ícone) na página. */

export const THEME_PRESETS: { name: string; hue: number }[] = [
  { name: "Bordô", hue: 20 },
  { name: "Terracota", hue: 45 },
  { name: "Âmbar", hue: 75 },
  { name: "Oliva", hue: 115 },
  { name: "Floresta", hue: 155 },
  { name: "Petróleo", hue: 205 },
  { name: "Marinho", hue: 255 },
  { name: "Ameixa", hue: 320 },
];

export function applyTheme(hue: number) {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--h", String(hue));
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", `oklch(0.2 0.014 ${hue})`);
}

export function applyBranding(storeName: string, logoVersion: number) {
  if (typeof document === "undefined") return;
  document.title = storeName;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  link.href = logoVersion ? `/api/logo?v=${logoVersion}` : "/favicon.ico";
}

export function setPageTitle(page: string | undefined, storeName: string) {
  if (typeof document === "undefined") return;
  document.title = page ? `${page} · ${storeName}` : storeName;
}
