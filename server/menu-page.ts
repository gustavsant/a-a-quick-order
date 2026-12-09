/**
 * Cardápio digital: a página que os clientes abrem no celular (/cardapio).
 *
 * É montada aqui no servidor, em HTML puro com um pouco de CSS e JS embutidos,
 * a partir do mesmo cardápio usado nos lançamentos. Assim ela abre rápido em
 * qualquer celular, não depende do sistema da equipe e o mesmo HTML serve para
 * publicar na internet (ver exportação em api.ts).
 *
 * As animações são um enfeite: sem JavaScript, com "reduzir movimento" ligado
 * no celular ou num navegador antigo, tudo aparece na hora, parado.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { categoryEn, menuCategories, onDigitalMenu } from "../src/lib/digital-menu";
import { formatBRL, normalizeText } from "../src/lib/format";
import type { Product, Settings } from "../src/lib/types";

export type MenuSettings = Pick<
  Settings,
  "storeName" | "products" | "menu" | "serviceRate" | "themeHue"
>;

export interface MenuAssets {
  /** endereço de uma imagem guardada (banner, fotos) */
  img: (id: string) => string;
  logo?: string;
  font?: string;
  /** endereço completo do banner, para a prévia ao compartilhar no WhatsApp */
  shareImage?: string;
}

// ------------------------------------------------------------------ cores
/** oklch → #rrggbb (os celulares antigos não entendem oklch no CSS). */
export function oklchToHex(l: number, c: number, h: number): string {
  const r = (h * Math.PI) / 180;
  const a = c * Math.cos(r);
  const b = c * Math.sin(r);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return (
    "#" +
    rgb
      .map((x) => {
        const v = Math.min(1, Math.max(0, x));
        const s = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
        return Math.round(s * 255)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

function palette(hue: number) {
  const k = (l: number, c: number, h = hue) => oklchToHex(l, c, h);
  return {
    light: {
      bg: k(0.975, 0.006, 85),
      surface: "#ffffff",
      text: k(0.22, 0.012),
      muted: k(0.5, 0.012),
      border: k(0.91, 0.008, 80),
      accent: k(0.42, 0.1),
      accentInk: "#ffffff",
      soft: k(0.955, 0.014),
      hero1: k(0.34, 0.07),
      hero2: k(0.2, 0.03),
      shine: "rgb(255 255 255 / .55)",
    },
    dark: {
      bg: k(0.17, 0.01),
      surface: k(0.215, 0.012),
      text: k(0.95, 0.008, 85),
      muted: k(0.73, 0.01),
      border: k(0.3, 0.012),
      accent: k(0.79, 0.075),
      accentInk: k(0.2, 0.02),
      soft: k(0.27, 0.025),
      hero1: k(0.3, 0.06),
      hero2: k(0.17, 0.02),
      shine: "rgb(255 255 255 / .08)",
    },
  };
}

// ------------------------------------------------------------------ texto
const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** Texto nos dois idiomas: o botão PT/EN escolhe qual aparece. */
function bi(pt: string, en: string | undefined, hasEn: boolean): string {
  const e = en?.trim();
  if (!hasEn || !e || e === pt) return esc(pt);
  return `<span class="pt">${esc(pt)}</span><span class="en" lang="en">${esc(e)}</span>`;
}

const UI = {
  search: ["Buscar no cardápio", "Search the menu"],
  closeSearch: ["Fechar busca", "Close search"],
  close: ["Fechar", "Close"],
  categories: ["Categorias", "Categories"],
  allCategories: ["Ver todas as categorias", "See all categories"],
  other: ["Outros", "Other"],
  byWeight: ["Servido por peso", "Priced by weight"],
  none: ["Nenhum prato encontrado.", "No dishes found."],
  soon: ["O cardápio está sendo preparado.", "The menu is being prepared."],
  prices: ["Preços em reais (R$).", "Prices in Brazilian reais (R$)."],
} as const;

const t = (k: keyof typeof UI, hasEn: boolean) => bi(UI[k][0], UI[k][1], hasEn);

/** aria-label que acompanha o idioma escolhido */
const label = (k: keyof typeof UI, hasEn: boolean) =>
  `aria-label="${esc(UI[k][0])}"${hasEn ? ` data-label-en="${esc(UI[k][1])}"` : ""}`;

/** "3 itens" / "3 items" */
const countOf = (n: number, hasEn: boolean) =>
  bi(`${n} ${n === 1 ? "item" : "itens"}`, `${n} ${n === 1 ? "item" : "items"}`, hasEn);

const ICON = {
  search:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  close:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  grid: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></svg>',
};

// ------------------------------------------------------------------ página
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : ""))
    .toUpperCase()
    .slice(0, 2);
}

/** "R$ 1.234,50" → R$ pequeno e o valor grande. */
function priceHtml(p: Product) {
  if (!(p.price > 0)) return "";
  const s = formatBRL(p.price).replace(/\u00a0/g, " ");
  const m = /^(\D*?)\s*([\d.,]+)$/.exec(s);
  const cur = m?.[1].trim();
  return `<span class="price">${cur ? `<span class="cur">${esc(cur)}</span>` : ""}<span class="val">${esc(m ? m[2] : s)}</span>${
    p.byWeight ? '<span class="kg">/kg</span>' : ""
  }</span>`;
}

function itemHtml(
  p: Product,
  cat: string,
  catEn: string | undefined,
  hasEn: boolean,
  a: MenuAssets,
) {
  const name = bi(p.name.trim(), p.nameEn, hasEn);
  const descPt = p.description?.trim() || (p.byWeight ? UI.byWeight[0] : "");
  const descEn = p.description?.trim() ? p.descriptionEn : p.byWeight ? UI.byWeight[1] : undefined;
  const desc = descPt ? bi(descPt, descEn, hasEn) : "";
  const photo = p.photo ? a.img(p.photo) : undefined;
  const q = normalizeText(
    [p.name, p.nameEn, p.description, p.descriptionEn, cat, catEn].filter(Boolean).join(" "),
  );
  // com foto ou descrição: tocar abre os detalhes (foto grande, descrição inteira)
  const open = !!(photo || p.description?.trim());
  const tag = open ? "button" : "div";
  const attrs = open
    ? ` type="button" aria-haspopup="dialog"${photo ? ` data-img="${esc(photo)}"` : ""}`
    : "";
  return `<li class="item reveal" data-q="${esc(q)}"><${tag} class="row"${attrs}><span class="txt"><span class="name">${name}</span>${
    desc ? `<span class="desc">${desc}</span>` : ""
  }${priceHtml(p)}</span>${
    photo
      ? `<span class="thumb"><img src="${esc(photo)}" alt="" loading="lazy" decoding="async" width="96" height="96"></span>`
      : ""
  }</${tag}></li>`;
}

export function renderMenuPage(s: MenuSettings, a: MenuAssets): string {
  const m = s.menu;
  const visible = s.products.filter(onDigitalMenu);
  const hasEn = visible.some((p) => p.nameEn?.trim() && p.nameEn.trim() !== p.name.trim());
  const groups = menuCategories(s.products, m.categoryOrder).map((c, i) => {
    const items = visible.filter((p) => (p.category?.trim() ?? "") === c);
    const coverId = m.categoryPhotos?.[c];
    const cover = coverId ? a.img(coverId) || undefined : undefined;
    const firstPhoto = items.find((p) => p.photo)?.photo;
    return {
      id: `c${i + 1}`,
      name: c,
      nameEn: categoryEn(c, m),
      items,
      cover,
      /** foto do quadrinho na lista de categorias: a da categoria ou a do 1º prato com foto */
      tile: cover ?? (firstPhoto ? a.img(firstPhoto) || undefined : undefined),
    };
  });
  const named = groups.length > 1 || (groups.length === 1 && groups[0].name !== "");
  const catName = (g: (typeof groups)[number]) =>
    g.name ? bi(g.name, g.nameEn, hasEn) : t("other", hasEn);
  const catInitial = (g: (typeof groups)[number]) =>
    g.name
      ? bi(initials(g.name).slice(0, 1), g.nameEn && initials(g.nameEn).slice(0, 1), hasEn)
      : bi("O", "O", hasEn);
  const pal = palette(s.themeHue);
  const vars = (p: (typeof pal)["light"]) =>
    `--bg:${p.bg};--surface:${p.surface};--text:${p.text};--muted:${p.muted};--border:${p.border};--accent:${p.accent};--accent-ink:${p.accentInk};--soft:${p.soft};--hero1:${p.hero1};--hero2:${p.hero2};--shine:${p.shine}`;
  const store = s.storeName.trim();
  const sub = m.subtitle.trim();
  const info = m.info.trim();
  const description = sub || `Cardápio de ${store}`;
  const service =
    s.serviceRate > 0
      ? bi(
          `Taxa de serviço de ${String(s.serviceRate).replace(".", ",")}% não incluída nos preços.`,
          `${s.serviceRate}% service charge not included in the prices.`,
          hasEn,
        )
      : "";

  const sections = groups
    .map((g) => {
      const head = (cls: string) =>
        `<div class="${cls}"><h2 id="${g.id}-t">${catName(g)}</h2><span class="count">${countOf(g.items.length, hasEn)}</span></div>`;
      const top = !named
        ? `<h2 id="${g.id}-t" class="sr">${t("categories", hasEn)}</h2>`
        : g.cover
          ? `<div class="cover reveal"><img src="${esc(g.cover)}" alt="" loading="lazy" decoding="async">${head("cat-head")}</div>`
          : head("cat-head reveal");
      return `<section class="cat" id="${g.id}" aria-labelledby="${g.id}-t">${top}<ul class="list">${g.items
        .map((p) => itemHtml(p, g.name, g.nameEn, hasEn, a))
        .join("")}</ul></section>`;
    })
    .join("");

  const chips = named
    ? groups
        .map(
          (g, i) =>
            `<a class="chip" href="#${g.id}"${i === 0 ? ' aria-current="true"' : ""}>${catName(g)}</a>`,
        )
        .join("")
    : "";

  // lista de todas as categorias (botão ao lado das abas): bom quando são muitas
  const showAll = named && groups.length > 1;
  const tiles = showAll
    ? groups
        .map(
          (g, i) =>
            `<li style="--i:${i}"><a class="tile" href="#${g.id}"${i === 0 ? ' aria-current="true"' : ""}>${
              g.tile
                ? `<span class="tile-img"><img src="${esc(g.tile)}" alt="" loading="lazy" decoding="async"></span>`
                : `<span class="tile-img mono" aria-hidden="true">${catInitial(g)}</span>`
            }<span class="tile-name">${catName(g)}</span><span class="tile-n">${countOf(g.items.length, hasEn)}</span></a></li>`,
        )
        .join("")
    : "";

  return `<!doctype html>
<html lang="pt-BR" data-lang="pt"${hasEn ? " data-has-en" : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Cardápio · ${esc(store)}</title>
<meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="${pal.light.bg}" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="${pal.dark.bg}" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="website">
<meta property="og:title" content="Cardápio · ${esc(store)}">
<meta property="og:description" content="${esc(description)}">
${a.shareImage ? `<meta property="og:image" content="${esc(a.shareImage)}">\n` : ""}${a.logo ? `<link rel="icon" href="${esc(a.logo)}">\n` : ""}<script>${HEAD_JS}</script>
<style>
${a.font ? `@font-face{font-family:"QO Display";src:url("${esc(a.font)}") format("woff2");font-weight:300 700;font-display:swap}` : ""}
:root{${vars(pal.light)};--sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--display:"QO Display","Cormorant Garamond",Georgia,"Times New Roman",serif;--ease:cubic-bezier(.2,.8,.2,1);--spring:cubic-bezier(.34,1.56,.64,1)}
@media (prefers-color-scheme:dark){:root{${vars(pal.dark)}}}
${CSS}
</style>
</head>
<body>
<header class="hero" id="top">
<div class="banner${m.banner ? "" : " plain"}">${m.banner ? `<img src="${esc(a.img(m.banner))}" alt="" fetchpriority="high">` : ""}</div>
${
  hasEn
    ? `<div class="lang" role="group" aria-label="Idioma / Language"><button type="button" data-set-lang="pt" aria-pressed="true">PT</button><button type="button" data-set-lang="en" aria-pressed="false">EN</button></div>\n`
    : ""
}<div class="brand">
${a.logo ? `<img class="logo" src="${esc(a.logo)}" alt="">` : `<div class="logo mono" aria-hidden="true">${esc(initials(store))}</div>`}
<h1>${esc(store)}</h1>
${sub ? `<p class="sub">${bi(sub, m.subtitleEn, hasEn)}</p>\n` : ""}${info ? `<p class="info">${bi(info, m.infoEn, hasEn)}</p>\n` : ""}</div>
</header>
${
  visible.length
    ? `<nav class="nav" id="nav" ${label("categories", hasEn)}>
<div class="nav-in">
<button type="button" class="icon-btn" id="open-search">${ICON.search}<span class="sr">${t("search", hasEn)}</span></button>
<div class="chips" id="chips"><span class="pill" aria-hidden="true"></span>${chips}</div>
${showAll ? `<button type="button" class="icon-btn" id="open-cats" aria-haspopup="dialog" aria-controls="cats">${ICON.grid}<span class="sr">${t("allCategories", hasEn)}</span></button>\n` : ""}<div class="searchbox"><input id="q" type="search" placeholder="${UI.search[0]}" data-ph-en="${UI.search[1]}" autocomplete="off" enterkeyhint="search" aria-label="${UI.search[0]}"><button type="button" class="icon-btn" id="close-search">${ICON.close}<span class="sr">${t("closeSearch", hasEn)}</span></button></div>
</div>
</nav>
<main id="menu">
${sections}
<p class="empty" id="empty" hidden>${t("none", hasEn)}</p>
</main>`
    : `<main><p class="empty">${t("soon", hasEn)}</p></main>`
}
<footer>
${hasEn ? `<p class="en" lang="en">${UI.prices[1]}</p>\n` : ""}${service ? `<p>${service}</p>\n` : ""}</footer>
<dialog class="sheet" id="sheet" aria-labelledby="sheet-name">
<button type="button" class="close" data-close ${label("close", hasEn)}>${ICON.close}</button>
<div class="sheet-media" id="sheet-media"><img class="sheet-img" id="sheet-img" alt=""></div>
<div class="sheet-body"><p class="kicker" id="sheet-cat"></p><h3 id="sheet-name"></h3><p class="desc" id="sheet-desc"></p><p class="price" id="sheet-price"></p></div>
</dialog>
${
  showAll
    ? `<dialog class="sheet cats" id="cats" aria-labelledby="cats-t">
<div class="cats-head"><h3 id="cats-t">${t("categories", hasEn)}</h3><button type="button" class="close" data-close ${label("close", hasEn)}>${ICON.close}</button></div>
<ul class="tiles">${tiles}</ul>
</dialog>
`
    : ""
}<script>${CLIENT_JS}</script>
</body>
</html>
`;
}

/**
 * Liga as animações antes de a página aparecer (assim nada pisca). Fica
 * desligado com "reduzir movimento" e em navegadores sem IntersectionObserver.
 */
const HEAD_JS = `try{if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&"IntersectionObserver"in window)document.documentElement.classList.add("anim")}catch(e){}`;

const CSS = `*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:76px}
@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 var(--sans);-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
html[data-lang=pt] .en,html[data-lang=en] .pt{display:none}
.sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
button{-webkit-user-select:none;user-select:none}

/* topo */
.hero{position:relative;max-width:720px;margin:0 auto}
.banner{position:relative;width:100%;aspect-ratio:16/9;max-height:340px;overflow:hidden;background:linear-gradient(160deg,var(--hero1),var(--hero2))}
.banner.plain{aspect-ratio:auto;height:150px}
.banner img{display:block;width:100%;height:100%;object-fit:cover}
.banner::after{content:"";position:absolute;inset:auto 0 0;height:45%;background:linear-gradient(transparent,rgb(0 0 0/.22));pointer-events:none}
@media (min-width:720px){.banner{border-radius:0 0 24px 24px}}
.brand{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;padding:0 20px 22px;margin-top:-54px}
.logo{width:108px;height:108px;border-radius:50%;background:#fff;border:4px solid var(--bg);box-shadow:0 8px 24px rgb(0 0 0/.16);object-fit:contain;padding:8px;display:grid;place-items:center}
.logo.mono{background:var(--accent);color:var(--accent-ink);font:600 40px/1 var(--display);padding:0}
h1{font-family:var(--display);font-weight:600;font-size:clamp(32px,8.5vw,42px);line-height:1.08;margin:12px 0 4px;text-wrap:balance}
.sub{margin:0;color:var(--muted);font-size:15.5px;text-wrap:balance}
.info{margin:8px 0 0;color:var(--muted);font-size:13.5px;white-space:pre-line}
.lang{position:absolute;z-index:2;top:calc(12px + env(safe-area-inset-top));right:12px;display:flex;gap:2px;padding:3px;border-radius:999px;background:rgb(0 0 0/.5);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.lang button{border:0;background:none;color:#fff;font:700 12px/1 var(--sans);letter-spacing:.06em;padding:8px 11px;border-radius:999px;cursor:pointer;transition:background-color .25s,color .25s}
.lang button[aria-pressed=true]{background:#fff;color:#141414}

/* barra das categorias: fica presa no topo enquanto o cliente rola */
.nav{position:-webkit-sticky;position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--border);transition:box-shadow .3s ease}
.nav.stuck{box-shadow:0 14px 26px -20px rgb(0 0 0/.55)}
@supports ((-webkit-backdrop-filter:blur(1px)) or (backdrop-filter:blur(1px))){.nav{background:color-mix(in srgb,var(--bg) 86%,transparent);-webkit-backdrop-filter:saturate(1.4) blur(14px);backdrop-filter:saturate(1.4) blur(14px)}}
.nav-in{display:flex;align-items:center;gap:8px;max-width:720px;margin:0 auto;padding:10px 12px}
.icon-btn{flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer;transition:transform .15s ease,background-color .2s}
.icon-btn:active{transform:scale(.9);background:var(--soft)}
.chips{position:relative;flex:1;min-width:0;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px 0;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 26px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 26px),transparent)}
.chips::-webkit-scrollbar{display:none}
.chips.scrolled{-webkit-mask-image:linear-gradient(90deg,transparent,#000 22px,#000 calc(100% - 26px),transparent);mask-image:linear-gradient(90deg,transparent,#000 22px,#000 calc(100% - 26px),transparent)}
.chip{position:relative;z-index:1;flex:none;display:flex;align-items:center;min-height:40px;padding:0 16px;border-radius:999px;border:1px solid var(--border);color:var(--text);text-decoration:none;font-size:15px;font-weight:600;white-space:nowrap;transition:color .3s ease,background-color .3s ease,border-color .3s ease,transform .15s ease}
.chip:active{transform:scale(.94)}
.chip[aria-current=true]{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.chips .chip:last-child{margin-right:22px}
.pill{display:none;position:absolute;z-index:0;top:2px;left:0;width:0;height:calc(100% - 4px);border-radius:999px;background:var(--accent);pointer-events:none;transition:transform .5s var(--ease),width .5s var(--ease)}
.chips.pill-on .pill{display:block}
.chips.pill-on .chip[aria-current=true]{background:transparent;border-color:transparent}
.searchbox{flex:1;display:flex;align-items:center;gap:8px;min-width:0}
.searchbox input{flex:1;min-width:0;height:44px;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:16px var(--sans);padding:0 16px;outline:none;-webkit-appearance:none;appearance:none}
.searchbox input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--soft)}
.searchbox input::-webkit-search-cancel-button,.searchbox input::-webkit-search-decoration{-webkit-appearance:none;appearance:none}
.nav.searching .chips,.nav.searching #open-search,.nav.searching #open-cats{display:none}
.nav:not(.searching) .searchbox{display:none}

/* categorias e pratos */
main{max-width:720px;margin:0 auto;padding:4px 16px 28px}
.cat{margin-top:34px}
.cat:first-child{margin-top:22px}
.cat-head{position:relative;display:flex;align-items:flex-end;gap:12px;margin:0 0 14px;padding-bottom:10px}
.cat-head::before{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:var(--border)}
.cat-head::after{content:"";position:absolute;left:0;bottom:-1px;width:46px;height:3px;border-radius:3px;background:var(--accent);transform-origin:left center;transition:transform .9s var(--ease) .2s}
.cat h2{flex:1;min-width:0;margin:0;font:600 31px/1.08 var(--display);text-wrap:balance}
.count{flex:none;padding-bottom:4px;color:var(--muted);font-size:12px;font-weight:700;letter-spacing:.09em;text-transform:uppercase}
.cover{position:relative;margin:0 0 14px;border-radius:18px;overflow:hidden;aspect-ratio:21/9;min-height:132px;background:linear-gradient(160deg,var(--hero1),var(--hero2))}
.cover img{display:block;width:100%;height:100%;object-fit:cover;transition:transform 1.4s var(--ease)}
.cover::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgb(0 0 0/0) 15%,rgb(0 0 0/.76))}
.cover .cat-head{position:absolute;z-index:1;left:0;right:0;bottom:0;margin:0;padding:16px 18px;color:#fff}
.cover .cat-head::before,.cover .cat-head::after{display:none}
.cover h2{font-size:34px;color:#fff;text-shadow:0 2px 12px rgb(0 0 0/.35)}
.cover .count{color:rgb(255 255 255/.92);text-shadow:0 1px 8px rgb(0 0 0/.55)}
/* durante a busca: sem contagem (seria a da categoria inteira) e capas mais baixas */
.filtering .count{display:none}
.filtering .cover{aspect-ratio:auto;height:92px;min-height:0}
.list{list-style:none;margin:0;padding:0;background:var(--surface);border:1px solid var(--border);border-radius:18px;overflow:hidden}
.item+.item{border-top:1px solid var(--border)}
.row{display:flex;gap:14px;align-items:center;width:100%;margin:0;padding:16px;border:0;background:none;color:inherit;font:inherit;text-align:left;transition:background-color .2s ease}
button.row{cursor:pointer}
button.row:active{background:var(--soft)}
button.row:focus-visible,.chip:focus-visible,.icon-btn:focus-visible,.lang button:focus-visible,.tile:focus-visible,.close:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.name{font-weight:650;font-size:17px;line-height:1.3}
.desc{color:var(--muted);font-size:14.5px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.price{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px;margin-top:6px;color:var(--accent);font-weight:750;line-height:1.1;font-variant-numeric:tabular-nums}
.price .cur{font-size:14px;font-weight:650}
.price .val{font-size:23px;letter-spacing:-.01em}
.price .kg{color:var(--muted);font-weight:550;font-size:14px}
.thumb{position:relative;flex:none;width:96px;height:96px;border-radius:14px;overflow:hidden;background:var(--soft)}
.thumb img{display:block;width:100%;height:100%;object-fit:cover;transition:opacity .5s ease,transform .6s var(--ease)}
@media (hover:hover){button.row:hover{background:color-mix(in srgb,var(--soft) 60%,transparent)}button.row:hover .thumb img{transform:scale(1.06)}}
.empty{text-align:center;color:var(--muted);padding:40px 12px}
footer{max-width:720px;margin:0 auto;padding:4px 24px calc(36px + env(safe-area-inset-bottom));text-align:center;color:var(--muted);font-size:13px}
footer p{margin:4px 0}

/* janelas: detalhe do prato e todas as categorias */
dialog.sheet{width:100%;max-width:560px;max-height:92vh;margin:auto auto 0;padding:0;border:0;border-radius:24px 24px 0 0;background:var(--surface);color:var(--text);overflow:auto;overscroll-behavior:contain;box-shadow:0 -10px 40px rgb(0 0 0/.22)}
@media (min-width:600px){dialog.sheet{margin:auto;border-radius:24px}}
dialog.sheet::backdrop{background:rgb(0 0 0/.5)}
.sheet .close{position:absolute;z-index:2;top:12px;right:12px;display:grid;place-items:center;width:40px;height:40px;border-radius:999px;border:0;background:rgb(0 0 0/.55);color:#fff;cursor:pointer;transition:transform .15s ease}
.sheet .close:active{transform:scale(.9)}
.sheet-media{overflow:hidden}
.sheet-img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--soft)}
.sheet-body{padding:20px 22px calc(26px + env(safe-area-inset-bottom))}
.kicker{margin:0 0 6px;color:var(--accent);font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.sheet-body h3{margin:0 0 8px;font:600 31px/1.12 var(--display)}
.sheet-body .desc{display:block;-webkit-line-clamp:unset;font-size:15.5px;margin:0 0 14px}
.sheet-body .price{margin:0}
.sheet-body .price .cur{font-size:16px}
.sheet-body .price .val{font-size:32px}
.sheet.noimg .sheet-body{padding-top:64px}
.sheet.noimg .close{background:var(--soft);color:var(--text)}
.cats-head{position:-webkit-sticky;position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 14px 12px 22px;background:var(--surface)}
.cats-head h3{margin:0;font:600 30px/1.1 var(--display)}
.cats .close{position:static;background:var(--soft);color:var(--text)}
.tiles{list-style:none;margin:0;padding:4px 16px calc(26px + env(safe-area-inset-bottom));display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 12px}
@media (min-width:480px){.tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
.tile{display:flex;flex-direction:column;gap:2px;color:var(--text);text-decoration:none;border-radius:16px;transition:transform .15s ease}
.tile:active{transform:scale(.96)}
.tile-img{position:relative;display:block;aspect-ratio:4/3;margin-bottom:6px;border-radius:14px;overflow:hidden;background:linear-gradient(160deg,var(--hero1),var(--hero2))}
.tile-img img{display:block;width:100%;height:100%;object-fit:cover}
.tile-img.mono{display:grid;place-items:center;color:#fff;font:600 44px/1 var(--display)}
.tile[aria-current=true] .tile-img{box-shadow:0 0 0 3px var(--surface),0 0 0 5px var(--accent)}
.tile-name{font-weight:650;font-size:15.5px;line-height:1.25}
.tile[aria-current=true] .tile-name{color:var(--accent)}
.tile-n{color:var(--muted);font-size:13px}

/* animações (só com a classe .anim, posta pelo script do topo) */
@keyframes rise{from{opacity:0;transform:translateY(14px)}}
@keyframes pop{from{opacity:0;transform:scale(.6)}}
@keyframes fade-in{from{opacity:0}}
@keyframes fade-out{to{opacity:0}}
@keyframes banner-in{from{opacity:0;transform:scale(1.08)}}
@keyframes sheet-in{from{transform:translateY(100%)}}
@keyframes sheet-out{to{transform:translateY(100%)}}
@keyframes pop-in{from{opacity:0;transform:translateY(18px) scale(.96)}}
@keyframes pop-out{to{opacity:0;transform:translateY(12px) scale(.96)}}
@keyframes zoom{from{transform:scale(1.08)}}
@keyframes shimmer{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
.anim .banner img{animation:banner-in 1.4s var(--ease) both}
.anim .logo{animation:pop .7s var(--spring) .1s both}
.anim .brand>h1{animation:rise .7s var(--ease) .2s both}
.anim .brand>.sub{animation:rise .7s var(--ease) .28s both}
.anim .brand>.info{animation:rise .7s var(--ease) .34s both}
.anim .lang{animation:fade-in .6s ease .3s both}
.anim .nav{animation:fade-in .6s ease .25s both}
.anim .reveal{opacity:0;transform:translateY(18px);transition:opacity .55s ease,transform .7s var(--ease)}
.anim .reveal.in{opacity:1;transform:none}
.anim .cat-head.reveal:not(.in)::after{transform:scaleX(0)}
.anim .cover.reveal:not(.in) img{transform:scale(1.12)}
.anim .thumb:not(.ok)::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 25%,var(--shine) 50%,transparent 75%);animation:shimmer 1.3s ease-in-out infinite}
.anim .thumb img,.anim .tile-img img{opacity:0}
.anim .thumb.ok img,.anim .tile-img.ok img{opacity:1}
.anim .tile-img img{transition:opacity .4s ease}
.anim .swap{animation:fade-in .45s ease}
.anim .nav.searching .searchbox{animation:fade-in .3s ease}
.anim dialog.sheet[open]{animation:sheet-in .45s cubic-bezier(.16,1,.3,1)}
.anim dialog.sheet[open]::backdrop{animation:fade-in .3s ease}
.anim dialog.sheet.closing{animation:sheet-out .26s cubic-bezier(.5,0,.75,0) forwards}
.anim dialog.sheet.closing::backdrop{animation:fade-out .26s ease forwards}
@media (min-width:600px){.anim dialog.sheet[open]{animation-name:pop-in}.anim dialog.sheet.closing{animation-name:pop-out}}
.anim dialog.sheet[open] .sheet-img{animation:zoom 1.1s var(--ease)}
.anim dialog.sheet[open] .sheet-body>*{animation:rise .5s var(--ease) .06s both}
.anim dialog.sheet[open] .sheet-body>:nth-child(2){animation-delay:.1s}
.anim dialog.sheet[open] .sheet-body>:nth-child(3){animation-delay:.14s}
.anim dialog.sheet[open] .sheet-body>:nth-child(4){animation-delay:.18s}
.anim dialog.cats[open] .tiles>li{animation:rise .5s var(--ease) both;animation-delay:min(calc(var(--i,0) * 40ms + 80ms),480ms)}
@media print{.anim .reveal{opacity:1!important;transform:none!important}.nav{position:static}}`;

/** Comportamento da página: idioma, categorias, busca, animações e janelas. */
const CLIENT_JS = `(function () {
  var d = document, root = d.documentElement, w = window;
  var anim = root.classList.contains("anim");
  var KEY = "qo-cardapio-lang";
  var q = d.getElementById("q");
  var hero = d.getElementById("top");
  var menuEl = d.getElementById("menu");
  var navEl = d.getElementById("nav");
  var chipsEl = d.getElementById("chips");
  var chips = chipsEl ? [].slice.call(chipsEl.querySelectorAll(".chip")) : [];
  var secs = chips.map(function (c) { return d.getElementById(c.getAttribute("href").slice(1)); });
  var pill = chipsEl ? chipsEl.querySelector(".pill") : null;
  var tiles = [].slice.call(d.querySelectorAll(".tile"));
  var current = 0, lock = 0, ticking = false;

  // ---------------------------------------------------------- categorias
  // a "pílula" desliza até a categoria da vez
  function placePill(instant) {
    if (!pill) return;
    var c = chips[current];
    if (!c || !c.offsetWidth) return;
    if (instant) pill.style.transition = "none";
    pill.style.width = c.offsetWidth + "px";
    pill.style.transform = "translateX(" + c.offsetLeft + "px)";
    if (instant) { void pill.offsetWidth; pill.style.transition = ""; }
  }
  function mark(list, i) {
    list.forEach(function (el, j) {
      if (j === i) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current");
    });
  }
  function activate(i) {
    current = i;
    mark(chips, i);
    mark(tiles, i);
    placePill(false);
    var c = chips[i];
    if (c && chipsEl.scrollWidth > chipsEl.clientWidth) {
      var left = c.offsetLeft - (chipsEl.clientWidth - c.offsetWidth) / 2;
      if (chipsEl.scrollTo) chipsEl.scrollTo({ left: left, behavior: anim ? "smooth" : "auto" });
      else chipsEl.scrollLeft = left;
    }
  }
  function goTo(i) {
    activate(i);
    lock = Date.now() + 900;
    secs[i].scrollIntoView({ block: "start", behavior: anim ? "smooth" : "auto" });
  }
  // a aba acompanha a rolagem; a barra ganha sombra quando gruda no topo
  function onScroll() {
    ticking = false;
    if (navEl && hero) navEl.classList.toggle("stuck", hero.getBoundingClientRect().bottom <= 1);
    if (Date.now() < lock || !secs.length) return;
    var top = (navEl ? navEl.offsetHeight : 0) + 24, idx = 0;
    for (var i = 0; i < secs.length; i++) {
      if (!secs[i].hidden && secs[i].getBoundingClientRect().top <= top) idx = i;
    }
    if (w.innerHeight + w.scrollY >= root.scrollHeight - 4) idx = secs.length - 1;
    if (idx !== current) activate(idx);
  }
  w.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  if (chips.length) {
    if (pill) chipsEl.classList.add("pill-on");
    chipsEl.addEventListener("scroll", function () {
      chipsEl.classList.toggle("scrolled", chipsEl.scrollLeft > 4);
    }, { passive: true });
    chips.forEach(function (c, i) {
      c.addEventListener("click", function (e) { e.preventDefault(); goTo(i); });
    });
    w.addEventListener("resize", function () { placePill(true); });
    w.addEventListener("load", function () { placePill(true); });
  }

  // ---------------------------------------------------------- idioma
  function setLang(l, fx) {
    root.setAttribute("data-lang", l);
    root.lang = l === "en" ? "en" : "pt-BR";
    d.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-lang") === l));
    });
    d.querySelectorAll("[data-label-en]").forEach(function (el) {
      if (!el.hasAttribute("data-label-pt")) el.setAttribute("data-label-pt", el.getAttribute("aria-label") || "");
      el.setAttribute("aria-label", el.getAttribute(l === "en" ? "data-label-en" : "data-label-pt"));
    });
    if (q) {
      if (!q.getAttribute("data-ph-pt")) q.setAttribute("data-ph-pt", q.placeholder);
      q.placeholder = q.getAttribute(l === "en" ? "data-ph-en" : "data-ph-pt");
      q.setAttribute("aria-label", q.placeholder);
    }
    placePill(true);
    if (fx && anim && menuEl) { menuEl.classList.remove("swap"); void menuEl.offsetWidth; menuEl.classList.add("swap"); }
  }
  if (root.hasAttribute("data-has-en")) {
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    var lang = (navigator.language || "pt").toLowerCase();
    setLang(saved === "pt" || saved === "en" ? saved : lang.indexOf("pt") === 0 ? "pt" : "en");
    d.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.addEventListener("click", function () {
        var l = b.getAttribute("data-set-lang");
        setLang(l, true);
        try { localStorage.setItem(KEY, l); } catch (e) {}
      });
    });
  } else placePill(true);
  onScroll();

  // ---------------------------------------------------------- animações ao rolar
  if (anim) {
    var io = new IntersectionObserver(function (entries) {
      var k = 0;
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        el.style.transitionDelay = Math.min(k++, 6) * 70 + "ms";
        el.classList.add("in");
        io.unobserve(el);
      });
    }, { rootMargin: "0px 0px -4% 0px" });
    d.querySelectorAll(".reveal").forEach(function (el) { io.observe(el); });
    // fotos aparecem suavemente quando terminam de carregar
    d.querySelectorAll(".thumb img,.tile-img img").forEach(function (img) {
      var box = img.parentNode;
      var ok = function () { box.classList.add("ok"); };
      if (img.complete && img.naturalWidth) ok();
      else {
        img.addEventListener("load", ok);
        img.addEventListener("error", function () { img.style.visibility = "hidden"; ok(); });
      }
    });
  }

  // ---------------------------------------------------------- busca
  var items = [].slice.call(d.querySelectorAll(".item"));
  var sections = [].slice.call(d.querySelectorAll(".cat"));
  var empty = d.getElementById("empty");
  function norm(s) { return s.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase(); }
  function filter() {
    var terms = norm(q.value).split(/\\s+/).filter(Boolean);
    items.forEach(function (it) {
      var hay = it.getAttribute("data-q");
      it.hidden = !terms.every(function (t) { return hay.indexOf(t) !== -1; });
    });
    var any = false;
    sections.forEach(function (s) {
      var vis = s.querySelector(".item:not([hidden])");
      s.hidden = !vis;
      if (vis) any = true;
    });
    if (empty) empty.hidden = any;
    root.classList.toggle("filtering", terms.length > 0);
  }
  var openBtn = d.getElementById("open-search"), closeBtn = d.getElementById("close-search");
  if (q && navEl) {
    q.addEventListener("input", filter);
    openBtn.addEventListener("click", function () {
      navEl.classList.add("searching");
      q.focus();
      if (menuEl && menuEl.getBoundingClientRect().top > navEl.offsetHeight + 1) navEl.scrollIntoView();
    });
    closeBtn.addEventListener("click", function () {
      q.value = "";
      filter();
      navEl.classList.remove("searching");
      placePill(true);
      openBtn.focus();
    });
    q.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeBtn.click();
      if (e.key === "Enter") q.blur();
    });
  }

  // ---------------------------------------------------------- janelas
  // abrem subindo de baixo; o "voltar" do celular fecha a janela em vez de sair do cardápio
  var openDlg = null, pushed = false, after = null;
  function openSheet(dlg) {
    dlg.classList.remove("closing");
    dlg.showModal();
    openDlg = dlg;
    d.body.style.overflow = "hidden";
    pushed = false;
    try { history.pushState({ qoSheet: 1 }, ""); pushed = true; } catch (e) {}
  }
  function finish(dlg, then, fromPop) {
    dlg.classList.remove("closing");
    if (dlg.open) dlg.close();
    d.body.style.overflow = "";
    openDlg = null;
    if (pushed && !fromPop) {
      // tira a entrada que a janela pôs no histórico; o que vem depois (ex.: rolar
      // até a categoria) espera o "voltar" terminar, senão ele desfaz a rolagem
      pushed = false;
      after = then || null;
      if (then) setTimeout(function () { if (after === then) { after = null; then(); } }, 500);
      history.back();
    } else {
      pushed = false;
      if (then) then();
    }
  }
  function closeSheet(dlg, then, fromPop) {
    if (!dlg.open || dlg.classList.contains("closing")) return;
    if (!anim) return finish(dlg, then, fromPop);
    dlg.classList.add("closing");
    var timer = setTimeout(end, 420);
    function end(e) {
      if (e && e.target !== dlg) return;
      clearTimeout(timer);
      dlg.removeEventListener("animationend", end);
      finish(dlg, then, fromPop);
    }
    dlg.addEventListener("animationend", end);
  }
  w.addEventListener("popstate", function () {
    if (openDlg) return closeSheet(openDlg, null, true);
    if (after) { var f = after; after = null; setTimeout(f, 0); }
  });
  [].forEach.call(d.querySelectorAll("dialog.sheet"), function (dlg) {
    if (typeof dlg.showModal !== "function") return;
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); closeSheet(dlg); });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) closeSheet(dlg); });
    dlg.addEventListener("close", function () {
      if (openDlg !== dlg) return;
      d.body.style.overflow = "";
      openDlg = null;
      if (pushed) { pushed = false; history.back(); }
    });
    [].forEach.call(dlg.querySelectorAll("[data-close]"), function (b) {
      b.addEventListener("click", function () { closeSheet(dlg); });
    });
  });

  // detalhes do prato: foto grande e descrição inteira
  var sheet = d.getElementById("sheet");
  if (sheet && typeof sheet.showModal === "function") {
    var media = d.getElementById("sheet-media"), img = d.getElementById("sheet-img");
    d.addEventListener("click", function (e) {
      var row = e.target.closest && e.target.closest("button.row");
      if (!row) return;
      var src = row.getAttribute("data-img");
      media.hidden = !src;
      if (src) img.src = src;
      sheet.classList.toggle("noimg", !src);
      var part = function (sel) { var el = row.querySelector(sel); return el ? el.innerHTML : ""; };
      var sec = row.closest(".cat"), h = sec && sec.querySelector("h2:not(.sr)");
      var kicker = d.getElementById("sheet-cat");
      kicker.innerHTML = h ? h.innerHTML : "";
      kicker.hidden = !kicker.innerHTML;
      d.getElementById("sheet-name").innerHTML = part(".name");
      var desc = d.getElementById("sheet-desc");
      desc.innerHTML = part(".desc");
      desc.hidden = !desc.innerHTML;
      d.getElementById("sheet-price").innerHTML = part(".price");
      openSheet(sheet);
    });
  }

  // todas as categorias: quadrinhos com foto; tocar leva até a categoria
  var cats = d.getElementById("cats"), openCats = d.getElementById("open-cats");
  if (cats && openCats && typeof cats.showModal === "function") {
    openCats.addEventListener("click", function () { openSheet(cats); });
    tiles.forEach(function (tile, i) {
      tile.addEventListener("click", function (e) {
        e.preventDefault();
        closeSheet(cats, function () { goTo(i); });
      });
    });
  }
})();`;

/** Página simples para quando o cardápio digital está desligado. */
export function renderUnavailablePage(storeName: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(storeName)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f8f5ef;color:#2b2522;text-align:center;padding:24px}h1{font:600 30px/1.2 Georgia,serif;margin:0 0 8px}p{margin:0;color:#6b625c}</style></head><body><div><h1>${esc(storeName)}</h1><p>O cardápio digital não está disponível no momento.<br>Peça o cardápio à nossa equipe.</p></div></body></html>`;
}

// ------------------------------------------------------------------ fonte
let fontCache: { file?: string } | undefined;
/** Fonte dos títulos (Cormorant Garamond): a mesma do sistema, já compilada. */
export function menuFontFile(): string | undefined {
  if (fontCache) return fontCache.file;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dirs = [
    path.join(here, "client", "assets"),
    path.join(here, "..", "dist", "client", "assets"),
    path.resolve("node_modules/@fontsource-variable/cormorant-garamond/files"),
  ];
  let file: string | undefined;
  for (const dir of dirs) {
    try {
      const name = fs
        .readdirSync(dir)
        .find((f) => /^cormorant-garamond-latin-wght-normal.*\.woff2$/.test(f));
      if (name) {
        file = path.join(dir, name);
        break;
      }
    } catch {
      /* pasta não existe */
    }
  }
  fontCache = { file };
  return file;
}
