/**
 * Cardápio digital: a página que os clientes abrem no celular (/cardapio).
 *
 * É montada aqui no servidor, em HTML puro com um pouco de CSS e JS embutidos,
 * a partir do mesmo cardápio usado nos lançamentos. Assim ela abre rápido em
 * qualquer celular, não depende do sistema da equipe e o mesmo HTML serve para
 * publicar na internet (ver exportação em api.ts).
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
  other: ["Outros", "Other"],
  byWeight: ["Servido por peso", "Priced by weight"],
  none: ["Nenhum prato encontrado.", "No dishes found."],
  soon: ["O cardápio está sendo preparado.", "The menu is being prepared."],
  prices: ["Preços em reais (R$).", "Prices in Brazilian reais (R$)."],
} as const;

const t = (k: keyof typeof UI, hasEn: boolean) => bi(UI[k][0], UI[k][1], hasEn);

const ICON = {
  search:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  close:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
};

// ------------------------------------------------------------------ página
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : ""))
    .toUpperCase()
    .slice(0, 2);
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
  const price =
    p.price > 0
      ? `${esc(formatBRL(p.price))}${p.byWeight ? '<span class="kg"> /kg</span>' : ""}`
      : "";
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
  return `<li class="item" data-q="${esc(q)}"><${tag} class="row"${attrs}><span class="txt"><span class="name">${name}</span>${
    desc ? `<span class="desc">${desc}</span>` : ""
  }${price ? `<span class="price">${price}</span>` : ""}</span>${
    photo
      ? `<img class="thumb" src="${esc(photo)}" alt="" loading="lazy" decoding="async" width="88" height="88">`
      : ""
  }</${tag}></li>`;
}

export function renderMenuPage(s: MenuSettings, a: MenuAssets): string {
  const m = s.menu;
  const visible = s.products.filter(onDigitalMenu);
  const hasEn = visible.some((p) => p.nameEn?.trim() && p.nameEn.trim() !== p.name.trim());
  const groups = menuCategories(s.products, m.categoryOrder).map((c, i) => ({
    id: `c${i + 1}`,
    name: c,
    nameEn: categoryEn(c, m),
    items: visible.filter((p) => (p.category?.trim() ?? "") === c),
  }));
  const named = groups.length > 1 || (groups.length === 1 && groups[0].name !== "");
  const catName = (g: (typeof groups)[number]) =>
    g.name ? bi(g.name, g.nameEn, hasEn) : t("other", hasEn);
  const pal = palette(s.themeHue);
  const vars = (p: (typeof pal)["light"]) =>
    `--bg:${p.bg};--surface:${p.surface};--text:${p.text};--muted:${p.muted};--border:${p.border};--accent:${p.accent};--accent-ink:${p.accentInk};--soft:${p.soft};--hero1:${p.hero1};--hero2:${p.hero2}`;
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
    .map(
      (g) =>
        `<section class="cat" id="${g.id}" aria-labelledby="${g.id}-t">${
          named
            ? `<h2 id="${g.id}-t">${catName(g)}</h2>`
            : `<h2 id="${g.id}-t" class="sr">${t("categories", hasEn)}</h2>`
        }<ul class="list">${g.items.map((p) => itemHtml(p, g.name, g.nameEn, hasEn, a)).join("")}</ul></section>`,
    )
    .join("");

  const chips = named
    ? groups
        .map(
          (g, i) =>
            `<a class="chip" href="#${g.id}"${i === 0 ? ' aria-current="true"' : ""}>${catName(g)}</a>`,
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
${a.shareImage ? `<meta property="og:image" content="${esc(a.shareImage)}">\n` : ""}${a.logo ? `<link rel="icon" href="${esc(a.logo)}">\n` : ""}<style>
${a.font ? `@font-face{font-family:"QO Display";src:url("${esc(a.font)}") format("woff2");font-weight:300 700;font-display:swap}` : ""}
:root{${vars(pal.light)};--sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--display:"QO Display","Cormorant Garamond",Georgia,"Times New Roman",serif}
@media (prefers-color-scheme:dark){:root{${vars(pal.dark)}}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:68px}
@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 var(--sans);-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
html[data-lang=pt] .en,html[data-lang=en] .pt{display:none}
.sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.hero{position:relative;max-width:720px;margin:0 auto}
.banner{width:100%;aspect-ratio:16/9;max-height:340px;overflow:hidden;background:linear-gradient(160deg,var(--hero1),var(--hero2))}
.banner.plain{aspect-ratio:auto;height:150px}
.banner img{display:block;width:100%;height:100%;object-fit:cover}
@media (min-width:720px){.banner{border-radius:0 0 24px 24px}}
.brand{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;padding:0 20px 20px;margin-top:-54px}
.logo{width:108px;height:108px;border-radius:50%;background:#fff;border:4px solid var(--bg);box-shadow:0 6px 20px rgb(0 0 0/.14);object-fit:contain;padding:8px;display:grid;place-items:center}
.logo.mono{background:var(--accent);color:var(--accent-ink);font:600 40px/1 var(--display);padding:0}
h1{font-family:var(--display);font-weight:600;font-size:clamp(30px,8vw,40px);line-height:1.08;margin:12px 0 4px;text-wrap:balance}
.sub{margin:0;color:var(--muted);font-size:15px;text-wrap:balance}
.info{margin:8px 0 0;color:var(--muted);font-size:13.5px;white-space:pre-line}
.lang{position:absolute;top:calc(12px + env(safe-area-inset-top));right:12px;display:flex;gap:2px;padding:3px;border-radius:999px;background:rgb(0 0 0/.5);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.lang button{border:0;background:none;color:#fff;font:700 12px/1 var(--sans);letter-spacing:.06em;padding:8px 11px;border-radius:999px;cursor:pointer}
.lang button[aria-pressed=true]{background:#fff;color:#141414}
.nav{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--border)}
@supports ((-webkit-backdrop-filter:blur(1px)) or (backdrop-filter:blur(1px))){.nav{background:color-mix(in srgb,var(--bg) 88%,transparent);-webkit-backdrop-filter:saturate(1.4) blur(12px);backdrop-filter:saturate(1.4) blur(12px)}}
.nav-in{display:flex;align-items:center;gap:8px;max-width:720px;margin:0 auto;padding:9px 12px 9px 16px}
.icon-btn{flex:none;display:grid;place-items:center;width:42px;height:42px;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer}
.chips{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;padding:2px 0;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}
.chips::-webkit-scrollbar{display:none}
.chips.scrolled{-webkit-mask-image:linear-gradient(90deg,transparent,#000 22px,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,transparent,#000 22px,#000 calc(100% - 28px),transparent)}
.chip{flex:none;padding:9px 15px;border-radius:999px;color:var(--text);text-decoration:none;font-size:14.5px;font-weight:500;white-space:nowrap}
.chip[aria-current=true]{background:var(--accent);color:var(--accent-ink)}
.chips .chip:last-child{margin-right:24px}
.searchbox{flex:1;display:flex;align-items:center;gap:8px;min-width:0}
.searchbox input{flex:1;min-width:0;height:42px;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:16px var(--sans);padding:0 16px;outline:none;-webkit-appearance:none;appearance:none}
.searchbox input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--soft)}
.searchbox input::-webkit-search-cancel-button,.searchbox input::-webkit-search-decoration{-webkit-appearance:none;appearance:none}
.nav.searching .chips,.nav.searching #open-search{display:none}
.nav:not(.searching) .searchbox{display:none}
main{max-width:720px;margin:0 auto;padding:6px 16px 28px}
.cat{margin-top:24px}
.cat h2{display:flex;align-items:center;gap:12px;margin:0 0 12px;font:600 27px/1.1 var(--display)}
.cat h2::after{content:"";flex:1;height:1px;background:var(--border)}
.list{list-style:none;margin:0;padding:0;background:var(--surface);border:1px solid var(--border);border-radius:16px;overflow:hidden}
.item+.item{border-top:1px solid var(--border)}
.row{display:flex;gap:14px;align-items:flex-start;width:100%;margin:0;padding:15px 16px;border:0;background:none;color:inherit;font:inherit;text-align:left}
button.row{cursor:pointer}
button.row:active{background:var(--soft)}
button.row:focus-visible,.chip:focus-visible,.icon-btn:focus-visible,.lang button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.name{font-weight:600;font-size:16.5px;line-height:1.3}
.desc{color:var(--muted);font-size:14px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.price{margin-top:2px;color:var(--accent);font-weight:650;font-size:15.5px;font-variant-numeric:tabular-nums}
.kg{color:var(--muted);font-weight:500;font-size:13.5px}
.thumb{flex:none;width:88px;height:88px;border-radius:12px;object-fit:cover;background:var(--soft)}
.empty{text-align:center;color:var(--muted);padding:40px 12px}
footer{max-width:720px;margin:0 auto;padding:4px 24px calc(36px + env(safe-area-inset-bottom));text-align:center;color:var(--muted);font-size:13px}
footer p{margin:4px 0}
dialog.sheet{width:100%;max-width:560px;max-height:92vh;margin:auto auto 0;padding:0;border:0;border-radius:22px 22px 0 0;background:var(--surface);color:var(--text);overflow:auto;overscroll-behavior:contain}
@media (min-width:600px){dialog.sheet{margin:auto;border-radius:22px}}
dialog.sheet::backdrop{background:rgb(0 0 0/.5)}
.sheet-img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--soft)}
.sheet-body{padding:20px 22px calc(26px + env(safe-area-inset-bottom))}
.sheet-body h3{margin:0 0 8px;font:600 30px/1.12 var(--display)}
.sheet-body .desc{display:block;-webkit-line-clamp:unset;font-size:15.5px;margin:0 0 12px}
.sheet-body .price{font-size:18px;margin:0}
.sheet form{position:absolute;top:12px;right:12px;margin:0}
.close{display:grid;place-items:center;width:40px;height:40px;border-radius:999px;border:0;background:rgb(0 0 0/.55);color:#fff;cursor:pointer}
.sheet.noimg .sheet-body{padding-top:64px}
.sheet.noimg .close{background:var(--soft);color:var(--text)}
</style>
</head>
<body>
<header class="hero">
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
    ? `<nav class="nav" id="nav" aria-label="${UI.categories[0]}">
<div class="nav-in">
<button type="button" class="icon-btn" id="open-search">${ICON.search}<span class="sr">${t("search", hasEn)}</span></button>
<div class="chips" id="chips">${chips}</div>
<div class="searchbox"><input id="q" type="search" placeholder="${UI.search[0]}" data-ph-en="${UI.search[1]}" autocomplete="off" enterkeyhint="search" aria-label="${UI.search[0]}"><button type="button" class="icon-btn" id="close-search">${ICON.close}<span class="sr">${t("closeSearch", hasEn)}</span></button></div>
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
<form method="dialog"><button class="close" aria-label="${UI.close[0]}">${ICON.close}</button></form>
<img class="sheet-img" id="sheet-img" alt="">
<div class="sheet-body"><h3 id="sheet-name"></h3><p class="desc" id="sheet-desc"></p><p class="price" id="sheet-price"></p></div>
</dialog>
<script>${CLIENT_JS}</script>
</body>
</html>
`;
}

/** Comportamento da página: idioma, categorias, busca e detalhes do prato. */
const CLIENT_JS = `(function () {
  var d = document, root = d.documentElement;
  var KEY = "qo-cardapio-lang";
  var q = d.getElementById("q");
  function setLang(l) {
    root.setAttribute("data-lang", l);
    root.lang = l === "en" ? "en" : "pt-BR";
    d.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-lang") === l));
    });
    if (q) {
      if (!q.getAttribute("data-ph-pt")) q.setAttribute("data-ph-pt", q.placeholder);
      q.placeholder = q.getAttribute(l === "en" ? "data-ph-en" : "data-ph-pt");
      q.setAttribute("aria-label", q.placeholder);
    }
  }
  if (root.hasAttribute("data-has-en")) {
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    var nav = (navigator.language || "pt").toLowerCase();
    setLang(saved === "pt" || saved === "en" ? saved : nav.indexOf("pt") === 0 ? "pt" : "en");
    d.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.addEventListener("click", function () {
        var l = b.getAttribute("data-set-lang");
        setLang(l);
        try { localStorage.setItem(KEY, l); } catch (e) {}
      });
    });
  }

  // categorias: a aba acompanha a rolagem e tocar leva até a seção
  var navEl = d.getElementById("nav");
  var chipsEl = d.getElementById("chips");
  var chips = chipsEl ? [].slice.call(chipsEl.querySelectorAll(".chip")) : [];
  var secs = chips.map(function (c) { return d.getElementById(c.getAttribute("href").slice(1)); });
  var lock = 0;
  function activate(i) {
    chips.forEach(function (c, j) {
      if (j === i) c.setAttribute("aria-current", "true"); else c.removeAttribute("aria-current");
    });
    var c = chips[i];
    if (c && chipsEl.scrollWidth > chipsEl.clientWidth) {
      var left = c.offsetLeft - chipsEl.offsetLeft - (chipsEl.clientWidth - c.offsetWidth) / 2;
      if (chipsEl.scrollTo) chipsEl.scrollTo({ left: left, behavior: "smooth" }); else chipsEl.scrollLeft = left;
    }
  }
  var current = 0, ticking = false;
  function spy() {
    ticking = false;
    if (Date.now() < lock || !secs.length) return;
    var top = (navEl ? navEl.offsetHeight : 0) + 24, idx = 0;
    for (var i = 0; i < secs.length; i++) if (secs[i].getBoundingClientRect().top <= top) idx = i;
    if (window.innerHeight + window.scrollY >= d.body.scrollHeight - 4) idx = secs.length - 1;
    if (idx !== current) { current = idx; activate(idx); }
  }
  if (chips.length) {
    chipsEl.addEventListener("scroll", function () {
      chipsEl.classList.toggle("scrolled", chipsEl.scrollLeft > 4);
    }, { passive: true });
    window.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; requestAnimationFrame(spy); }
    }, { passive: true });
    chips.forEach(function (c, i) {
      c.addEventListener("click", function (e) {
        e.preventDefault();
        current = i;
        activate(i);
        lock = Date.now() + 900;
        secs[i].scrollIntoView({ block: "start" });
      });
    });
  }

  // busca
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
  }
  var openBtn = d.getElementById("open-search"), closeBtn = d.getElementById("close-search");
  if (q && navEl) {
    q.addEventListener("input", filter);
    openBtn.addEventListener("click", function () {
      navEl.classList.add("searching");
      q.focus();
      var m = d.getElementById("menu");
      if (m && m.getBoundingClientRect().top > navEl.offsetHeight + 1) navEl.scrollIntoView();
    });
    closeBtn.addEventListener("click", function () {
      q.value = "";
      filter();
      navEl.classList.remove("searching");
      openBtn.focus();
    });
    q.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeBtn.click();
      if (e.key === "Enter") q.blur();
    });
  }

  // detalhes do prato: foto grande e descrição inteira
  var sheet = d.getElementById("sheet");
  if (sheet && typeof sheet.showModal === "function") {
    var img = d.getElementById("sheet-img");
    d.addEventListener("click", function (e) {
      var row = e.target.closest && e.target.closest("button.row");
      if (!row) return;
      var src = row.getAttribute("data-img");
      img.hidden = !src;
      if (src) img.src = src;
      sheet.classList.toggle("noimg", !src);
      var part = function (sel) { var el = row.querySelector(sel); return el ? el.innerHTML : ""; };
      d.getElementById("sheet-name").innerHTML = part(".name");
      var desc = d.getElementById("sheet-desc");
      desc.innerHTML = part(".desc");
      desc.hidden = !desc.innerHTML;
      d.getElementById("sheet-price").innerHTML = part(".price");
      sheet.showModal();
      d.body.style.overflow = "hidden";
    });
    sheet.addEventListener("click", function (e) { if (e.target === sheet) sheet.close(); });
    sheet.addEventListener("close", function () { d.body.style.overflow = ""; });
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
