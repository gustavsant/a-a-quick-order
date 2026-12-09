/**
 * Fotos do cardápio digital (banner, capas das categorias e pratos). São reduzidas aqui no
 * navegador e enviadas em JPG — o servidor só guarda. Assim uma foto de
 * 5 MB do celular vira ~150 KB e o cardápio abre rápido no 4G do cliente.
 */
import { api } from "./api";

export type MenuImageKind = "banner" | "cover" | "photo";

/**
 * Tamanho máximo de cada tipo: o banner ocupa a tela toda; a capa da categoria,
 * a largura da lista; o prato, no máximo meia tela.
 */
const MAX_SIDE: Record<MenuImageKind, number> = { banner: 1600, cover: 1400, photo: 900 };

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não consegui abrir esta imagem. Use uma foto JPG ou PNG."));
    };
    img.src = url;
  });
}

/** Reduz a foto em etapas (fica mais nítida do que reduzir de uma vez) e devolve um JPG. */
export async function prepareMenuImage(file: File, kind: MenuImageKind): Promise<string> {
  if (file.size > 15_000_000) throw new Error("Imagem muito grande (máx. 15 MB)");
  const img = await loadImage(file);
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  if (!w0 || !h0) throw new Error("Não consegui abrir esta imagem. Use uma foto JPG ou PNG.");
  // banner: limita a largura; capa e prato: limitam o lado maior
  const side = kind === "banner" ? w0 : Math.max(w0, h0);
  const scale = Math.min(1, MAX_SIDE[kind] / side);
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));

  let src: CanvasImageSource = img;
  let sw = w0;
  let sh = h0;
  while (sw / 2 >= w * 1.1) {
    const half = document.createElement("canvas");
    half.width = Math.round(sw / 2);
    half.height = Math.round(sh / 2);
    const hctx = half.getContext("2d")!;
    hctx.imageSmoothingQuality = "high";
    hctx.drawImage(src, 0, 0, half.width, half.height);
    src = half;
    sw = half.width;
    sh = half.height;
  }

  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; // PNG com fundo transparente não fica preto no JPG
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.82);
}

/** Prepara e guarda no servidor; devolve o id da imagem. */
export async function uploadMenuImage(file: File, kind: MenuImageKind): Promise<string> {
  const dataUrl = await prepareMenuImage(file, kind);
  const { id } = await api<{ id: string }>("/api/media", {
    method: "POST",
    body: { dataUrl },
    timeout: 60_000,
  });
  return id;
}

/** Endereço público de uma imagem guardada. */
export const menuImageUrl = (id: string) => `/cardapio/img/${id}`;
