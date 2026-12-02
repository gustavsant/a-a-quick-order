/** Aplica a identidade da loja (cor, nome, ícone) na página. */

export const THEME_PRESETS: { name: string; hue: number }[] = [
  { name: "Açaí", hue: 305 },
  { name: "Morango", hue: 355 },
  { name: "Tomate", hue: 28 },
  { name: "Laranja", hue: 55 },
  { name: "Limão", hue: 135 },
  { name: "Menta", hue: 165 },
  { name: "Oceano", hue: 225 },
  { name: "Anil", hue: 270 },
];

export function applyTheme(hue: number) {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--h", String(hue));
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", `oklch(0.28 0.13 ${hue})`);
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
