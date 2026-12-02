/**
 * Gera os bytes ESC/POS (padrão das impressoras térmicas: Epson, Elgin,
 * Bematech, Knup, POS-58/80 genéricas...) a partir do layout do recibo.
 */
import type { LogoRaster, PrinterEncoding, PrinterSettings } from "../../src/lib/types";
import type { ReceiptLine } from "../../src/lib/receipt";

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/** Caracteres 0x80–0xFF de cada code page (gerado a partir das tabelas oficiais). */
const HIGH_CHARS: Record<Exclude<PrinterEncoding, "ascii">, string> = {
  cp850:
    "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0",
  cp860:
    "ÇüéâãàÁçêÊèÍÔìÃÂÉÀÈôõòÚùÌÕÜ¢£Ù₧ÓáíóúñÑªº¿Ò¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0",
};

/** Número da tabela para o comando ESC t n */
const CODEPAGE_NUMBER: Record<Exclude<PrinterEncoding, "ascii">, number> = {
  cp850: 2,
  cp860: 3,
};

const REPLACEMENTS: Record<string, string> = {
  "\u00a0": " ",
  "‘": "'",
  "’": "'",
  "“": '"',
  "”": '"',
  "–": "-",
  "—": "-",
  "…": "...",
  "•": "*",
  "€": "EUR",
};

const tables = new Map<string, Map<string, number>>();
function tableFor(enc: Exclude<PrinterEncoding, "ascii">): Map<string, number> {
  let t = tables.get(enc);
  if (!t) {
    t = new Map();
    [...HIGH_CHARS[enc]].forEach((ch, i) => t!.set(ch, 0x80 + i));
    tables.set(enc, t);
  }
  return t;
}

/** Converte texto para os bytes da code page da impressora. */
export function encodeText(text: string, encoding: PrinterEncoding): number[] {
  const out: number[] = [];
  const table = encoding === "ascii" ? undefined : tableFor(encoding);
  for (const raw of text) {
    const ch = REPLACEMENTS[raw] ?? raw;
    if (ch.length > 1 && !/[\ud800-\udfff]/.test(ch)) {
      out.push(...encodeText(ch, encoding));
      continue;
    }
    const code = ch.codePointAt(0)!;
    if (code === 0x0a || (code >= 0x20 && code < 0x7f)) {
      out.push(code);
      continue;
    }
    if (code < 0x20 || code === 0x7f) continue; // controle
    const mapped = table?.get(ch);
    if (mapped !== undefined) {
      out.push(mapped);
      continue;
    }
    // sem equivalente: tenta tirar o acento (é -> e); emojis e afins são ignorados
    const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (base.length === 1 && base.charCodeAt(0) >= 0x20 && base.charCodeAt(0) < 0x7f) {
      out.push(base.charCodeAt(0));
    } else if (code < 0x2000) {
      out.push(0x3f); // "?"
    }
  }
  return out;
}

function rasterCommands(logo: LogoRaster): number[] {
  const bytes = Buffer.from(logo.data, "base64");
  const rowBytes = logo.width / 8;
  const out: number[] = [];
  const BAND = 128; // em faixas, para não estourar o buffer de impressoras simples
  for (let y = 0; y < logo.height; y += BAND) {
    const h = Math.min(BAND, logo.height - y);
    out.push(GS, 0x76, 0x30, 0x00, rowBytes & 0xff, rowBytes >> 8, h & 0xff, h >> 8);
    for (let i = y * rowBytes; i < (y + h) * rowBytes; i++) out.push(bytes[i] ?? 0);
  }
  return out;
}

export function renderEscPos(
  lines: ReceiptLine[],
  printer: Pick<PrinterSettings, "paperWidth" | "encoding" | "cut">,
  logo?: LogoRaster,
): Buffer {
  const cols = printer.paperWidth === 80 ? 48 : 32;
  const out: number[] = [ESC, 0x40]; // inicializa
  if (printer.encoding !== "ascii") out.push(ESC, 0x74, CODEPAGE_NUMBER[printer.encoding]);

  for (const line of lines) {
    if (line.kind === "logo") {
      if (!logo) continue;
      out.push(ESC, 0x61, 1, ...rasterCommands(logo), LF, ESC, 0x61, 0);
    } else if (line.kind === "divider") {
      out.push(...encodeText("-".repeat(cols), "ascii"), LF);
    } else if (line.kind === "feed") {
      out.push(ESC, 0x64, Math.min(line.lines, 10));
    } else {
      const align = line.align === "center" ? 1 : line.align === "right" ? 2 : 0;
      out.push(ESC, 0x61, align);
      out.push(ESC, 0x45, line.bold ? 1 : 0);
      // GS ! n: 0x11 = largura e altura dobradas; 0x01 = só altura
      out.push(GS, 0x21, line.double ? 0x11 : line.tall ? 0x01 : 0x00);
      out.push(...encodeText(line.text, printer.encoding), LF);
      out.push(GS, 0x21, 0x00, ESC, 0x45, 0, ESC, 0x61, 0);
    }
  }

  if (printer.cut)
    out.push(GS, 0x56, 0x42, 0x00); // avança e corta (parcial)
  else out.push(ESC, 0x64, 2);
  return Buffer.from(out);
}
