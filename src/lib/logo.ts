/**
 * Prepara o logo enviado pelo usuário:
 *  - uma versão reduzida (PNG) para exibir no site
 *  - uma versão em preto e branco (1 bit) para a impressora térmica
 * A conversão é feita aqui no navegador para o servidor não precisar de
 * bibliotecas de imagem.
 */
import type { LogoRaster } from "./types";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não consegui ler esta imagem"));
    img.src = src;
  });
}

function fit(w: number, h: number, maxW: number, maxH: number) {
  const s = Math.min(1, maxW / w, maxH / h);
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

function toDisplayDataUrl(img: HTMLImageElement): string {
  const { w, h } = fit(img.naturalWidth || 256, img.naturalHeight || 256, 256, 256);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(img, 0, 0, w, h);
  return c.toDataURL("image/png");
}

/** Converte para 1 bit com pontilhado (Floyd–Steinberg). */
function toRaster(img: HTMLImageElement, maxW = 288, maxH = 144): LogoRaster {
  const size = fit(img.naturalWidth || maxW, img.naturalHeight || maxH, maxW, maxH);
  const w = Math.max(8, Math.floor(size.w / 8) * 8);
  const h = size.h;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;

  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  }
  const bytes = new Uint8Array((w / 8) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const old = gray[i];
      const black = old < 128;
      const err = old - (black ? 0 : 255);
      if (black) bytes[y * (w / 8) + (x >> 3)] |= 0x80 >> (x & 7);
      if (x + 1 < w) gray[i + 1] += (err * 7) / 16;
      if (y + 1 < h) {
        if (x > 0) gray[i + w - 1] += (err * 3) / 16;
        gray[i + w] += (err * 5) / 16;
        if (x + 1 < w) gray[i + w + 1] += err / 16;
      }
    }
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { width: w, height: h, data: btoa(bin) };
}

export async function prepareLogo(file: File): Promise<{ dataUrl: string; raster: LogoRaster }> {
  if (file.size > 8_000_000) throw new Error("Imagem muito grande (máx. 8 MB)");
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return { dataUrl: toDisplayDataUrl(img), raster: toRaster(img) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Desenha o logo 1-bit (como sai na impressora) para pré-visualização. */
export function rasterToDataUrl(r: LogoRaster): string {
  const c = document.createElement("canvas");
  c.width = r.width;
  c.height = r.height;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(r.width, r.height);
  const bin = atob(r.data);
  for (let y = 0; y < r.height; y++) {
    for (let x = 0; x < r.width; x++) {
      const on = bin.charCodeAt(y * (r.width / 8) + (x >> 3)) & (0x80 >> (x & 7));
      const i = (y * r.width + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = on ? 0 : 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}
