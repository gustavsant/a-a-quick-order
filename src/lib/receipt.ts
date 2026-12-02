/**
 * Layout do recibo/comanda, independente de onde será exibido.
 * O mesmo layout é usado para:
 *  - a pré-visualização no navegador (components/Receipt.tsx)
 *  - a impressão direta ESC/POS feita pelo servidor (server/printer/escpos.ts)
 */
import type { Order } from "./types";
import { PAYMENT_LABELS } from "./types";
import { formatBRL } from "./format";

export type Align = "left" | "center" | "right";

export type ReceiptLine =
  | { kind: "text"; text: string; align: Align; bold: boolean; double: boolean }
  | { kind: "divider" }
  | { kind: "logo" }
  | { kind: "feed"; lines: number };

export interface ReceiptOptions {
  storeName: string;
  footerText?: string;
  columns: number;
  showLogo: boolean;
  printWhatsappText: boolean;
  /** Título opcional (ex: "TESTE DE IMPRESSÃO") no lugar de "COMANDA #N" */
  title?: string;
}

export function columnsFor(paperWidth: 58 | 80): number {
  return paperWidth === 80 ? 48 : 32;
}

const money = (v: number) => formatBRL(v).replace(/\u00a0/g, " ");

/** Quebra o texto em linhas de no máximo `width` caracteres (respeita \n). */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.replace(/\r/g, "").split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    // mantém o recuo inicial (ex: "   obs: ...") em todas as linhas do parágrafo
    const indent = (paragraph.match(/^ */)?.[0] ?? "").slice(0, Math.floor(width / 3));
    const room = width - indent.length;
    let line = "";
    for (let word of words) {
      while (word.length > room) {
        if (line) {
          out.push(indent + line);
          line = "";
        }
        out.push(indent + word.slice(0, room));
        word = word.slice(room);
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= room) line += " " + word;
      else {
        out.push(indent + line);
        line = word;
      }
    }
    if (line) out.push(indent + line);
  }
  return out;
}

/** Texto à esquerda e valor encostado à direita, quebrando se não couber. */
export function twoCols(left: string, right: string, width: number): string[] {
  const lines = wrap(left, width);
  const last = lines[lines.length - 1] ?? "";
  if (last.length + 1 + right.length <= width) {
    lines[lines.length - 1] = last + " ".repeat(width - last.length - right.length) + right;
  } else {
    lines.push(" ".repeat(Math.max(0, width - right.length)) + right);
  }
  return lines;
}

export function buildReceipt(order: Order, opts: ReceiptOptions): ReceiptLine[] {
  const W = opts.columns;
  const lines: ReceiptLine[] = [];
  const text = (t: string, o: Partial<{ align: Align; bold: boolean; double: boolean }> = {}) => {
    const double = !!o.double;
    for (const l of wrap(t, double ? Math.floor(W / 2) : W)) {
      lines.push({ kind: "text", text: l, align: o.align ?? "left", bold: !!o.bold, double });
    }
  };
  /** usa letra dupla só se couber em uma linha */
  const big = (t: string) => t.length <= Math.floor(W / 2);
  const divider = () => lines.push({ kind: "divider" });

  if (opts.showLogo) lines.push({ kind: "logo" });

  const store = opts.storeName.trim();
  if (store) text(store, { align: "center", bold: true, double: big(store) });

  const date = new Date(order.createdAt);
  text(
    `${date.toLocaleDateString("pt-BR")} ${date.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    })}`,
    { align: "center" },
  );
  const title = opts.title ?? `COMANDA #${order.number}`;
  text(title, { align: "center", bold: true, double: big(title) });
  if (order.status === "cancelled") text("*** CANCELADA ***", { align: "center", bold: true });
  divider();

  if (order.customerName) {
    text(`Cliente: ${order.customerName}`, { bold: true });
    divider();
  }

  if (opts.printWhatsappText && order.whatsappText?.trim()) {
    text("Pedido original:");
    text(order.whatsappText.trim());
    divider();
  }

  text("Resumo do pedido:");
  for (const it of order.items) {
    for (const l of twoCols(`${it.qty}x ${it.name}`, money(it.qty * it.unitPrice), W)) {
      lines.push({ kind: "text", text: l, align: "left", bold: false, double: false });
    }
    if (it.qty > 1) text(`   (${money(it.unitPrice)} cada)`);
    if (it.notes) text(`   obs: ${it.notes}`);
  }
  divider();

  const totalStr = money(order.total);
  const totalDouble = `TOTAL ${totalStr}`.length <= Math.floor(W / 2);
  for (const l of twoCols("TOTAL", totalStr, totalDouble ? Math.floor(W / 2) : W)) {
    lines.push({ kind: "text", text: l, align: "left", bold: true, double: totalDouble });
  }

  if (order.status === "paid") {
    text(`Pago: ${order.paymentMethod ? PAYMENT_LABELS[order.paymentMethod] : "sim"}`);
  } else if (order.status === "pending") {
    text(
      order.paymentMethod
        ? `Pagamento: ${PAYMENT_LABELS[order.paymentMethod]}`
        : "Pagamento: pendente",
    );
  }

  if (order.notes?.trim()) {
    divider();
    text("Obs:", { bold: true });
    text(order.notes.trim());
  }

  if (opts.footerText?.trim()) {
    divider();
    text(opts.footerText.trim(), { align: "center" });
  }

  lines.push({ kind: "feed", lines: 3 });
  return lines;
}

/** Versão em texto puro (usada em testes e logs). */
export function receiptToText(lines: ReceiptLine[], columns: number): string {
  const out: string[] = [];
  for (const l of lines) {
    if (l.kind === "divider") out.push("-".repeat(columns));
    else if (l.kind === "logo") out.push("[logo]");
    else if (l.kind === "feed") for (let i = 0; i < l.lines; i++) out.push("");
    else {
      const w = l.double ? Math.floor(columns / 2) : columns;
      const pad =
        l.align === "center"
          ? Math.floor((w - l.text.length) / 2)
          : l.align === "right"
            ? w - l.text.length
            : 0;
      out.push(" ".repeat(Math.max(0, pad)) + l.text);
    }
  }
  return out.join("\n");
}
