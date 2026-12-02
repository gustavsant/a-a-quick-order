/**
 * Layouts de impressão, independentes de onde serão exibidos:
 *  - PEDIDO: vai para a cozinha quando itens de cozinha são lançados (sem valores)
 *  - CONFERÊNCIA: a conta do cliente/hóspede, com taxa de serviço
 * Os mesmos layouts são usados na pré-visualização no navegador
 * (components/Receipt.tsx) e na impressão direta ESC/POS (server/printer/escpos.ts).
 */
import type { KitchenTicket, Order } from "./types";
import { billOf, PAYMENT_LABELS } from "./types";
import { formatBRL } from "./format";

export type Align = "left" | "center" | "right";

export type ReceiptLine =
  | {
      kind: "text";
      text: string;
      align: Align;
      bold: boolean;
      /** largura e altura dobradas (metade das colunas) */
      double: boolean;
      /** só a altura dobrada (mantém as colunas) — boa leitura na cozinha */
      tall?: boolean;
    }
  | { kind: "divider" }
  | { kind: "logo" }
  | { kind: "feed"; lines: number };

export interface BillOptions {
  storeName: string;
  footerText?: string;
  columns: number;
  showLogo: boolean;
  /** taxa de serviço (%) para comandas ainda abertas */
  serviceRate: number;
  /** título no lugar de "CONFERÊNCIA" (ex: "TESTE DE IMPRESSÃO") */
  title?: string;
}

export interface KitchenOptions {
  columns: number;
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

type TextOpts = Partial<{ align: Align; bold: boolean; double: boolean; tall: boolean }>;

function writer(W: number) {
  const lines: ReceiptLine[] = [];
  const text = (t: string, o: TextOpts = {}) => {
    const double = !!o.double;
    for (const l of wrap(t, double ? Math.floor(W / 2) : W)) {
      lines.push({
        kind: "text",
        text: l,
        align: o.align ?? "left",
        bold: !!o.bold,
        double,
        ...(o.tall && !double ? { tall: true } : {}),
      });
    }
  };
  const raw = (t: string, o: TextOpts = {}) =>
    lines.push({
      kind: "text",
      text: t,
      align: o.align ?? "left",
      bold: !!o.bold,
      double: !!o.double,
      ...(o.tall ? { tall: true } : {}),
    });
  /** usa letra dupla só se couber em uma linha */
  const fitsDouble = (t: string) => t.length <= Math.floor(W / 2);
  const divider = () => lines.push({ kind: "divider" });
  return { lines, text, raw, fitsDouble, divider };
}

const dateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${d.toLocaleTimeString(
    "pt-BR",
    { hour: "2-digit", minute: "2-digit" },
  )}`;
};

const upper = (t: string) => t.toLocaleUpperCase("pt-BR");

/** PEDIDO para a cozinha: itens em letra alta, sem valores. */
export function buildKitchenTicket(
  order: Pick<Order, "number" | "customerName" | "notes">,
  ticket: KitchenTicket,
  opts: KitchenOptions,
): ReceiptLine[] {
  const W = opts.columns;
  const { lines, text, fitsDouble, divider } = writer(W);

  const onlyCancel = ticket.lines.every((l) => l.kind === "cancel");
  const head = onlyCancel ? "CANCELAMENTO" : "PEDIDO";
  text(head, { align: "center", bold: true, double: fitsDouble(head) });
  text(`Comanda #${order.number} · Pedido ${ticket.n}`, { align: "center", bold: true });
  const who = order.customerName?.trim();
  if (who)
    text(who, { align: "center", bold: true, double: fitsDouble(who), tall: !fitsDouble(who) });
  text([dateTime(ticket.at), ticket.by].filter(Boolean).join(" · "), { align: "center" });

  const section = (kind: "add" | "cancel" | "change", title?: string) => {
    const ls = ticket.lines.filter((l) => l.kind === kind);
    if (!ls.length) return;
    divider();
    if (title) text(title, { align: "center", bold: true, double: fitsDouble(title) });
    for (const l of ls) {
      text(`${l.qty}x ${upper(l.name)}`, { bold: true, tall: true });
      if (l.notes) text(`   > ${l.notes}`, { bold: true, tall: true });
    }
  };
  section("add");
  section("cancel", onlyCancel ? undefined : "CANCELAR");
  section("change", "ALTERAR OBS.");

  divider();
  lines.push({ kind: "feed", lines: 3 });
  return lines;
}

/** Junta itens iguais (mesmo nome e preço) lançados em momentos diferentes. */
function mergeForBill(order: Order) {
  const map = new Map<string, { name: string; qty: number; unitPrice: number }>();
  for (const it of order.items) {
    const k = `${it.name}\u0000${it.unitPrice}`;
    const cur = map.get(k);
    if (cur) cur.qty += it.qty;
    else map.set(k, { name: it.name, qty: it.qty, unitPrice: it.unitPrice });
  }
  return [...map.values()];
}

/** CONFERÊNCIA: a conta com valores unitários, totais e taxa de serviço. */
export function buildBill(order: Order, opts: BillOptions): ReceiptLine[] {
  const W = opts.columns;
  const { lines, text, raw, fitsDouble, divider } = writer(W);
  const cols = (l: string, r: string, o: TextOpts = {}) => {
    for (const t of twoCols(l, r, W)) raw(t, o);
  };

  if (opts.showLogo) lines.push({ kind: "logo" });
  const store = opts.storeName.trim();
  if (store) text(store, { align: "center", bold: true, double: fitsDouble(store) });

  const title = opts.title ?? (order.status === "paid" ? "CONTA PAGA" : "CONFERÊNCIA");
  text(title, { align: "center", bold: true, double: fitsDouble(title) });
  if (order.status === "cancelled")
    text("*** COMANDA CANCELADA ***", { align: "center", bold: true });
  divider();

  text(`Comanda #${order.number}`, { bold: true });
  if (order.customerName?.trim()) text(`Cliente: ${order.customerName.trim()}`, { bold: true });
  text(`Aberta em: ${dateTime(order.createdAt)}`);
  text(
    order.status === "paid" && order.paidAt
      ? `Paga em: ${dateTime(order.paidAt)}`
      : `Emitida em: ${dateTime(new Date().toISOString())}`,
  );
  divider();

  const items = mergeForBill(order);
  if (!items.length) text("Nenhum item lançado.", { align: "center" });
  for (const it of items) {
    text(`${it.qty}x ${it.name}`);
    cols(`   ${it.qty} x ${money(it.unitPrice)}`, money(it.qty * it.unitPrice));
  }
  divider();

  const bill = billOf(order, opts.serviceRate);
  cols("Subtotal", money(bill.subtotal));
  if (bill.rate > 0) {
    const pct = String(bill.rate).replace(".", ",");
    cols(`Taxa de serviço (${pct}%)`, money(bill.fee));
    divider();
    text(`TOTAL COM SERVIÇO (${pct}%)`, { bold: true });
  } else {
    divider();
    text("TOTAL", { bold: true });
  }
  const totalStr = money(bill.total);
  text(totalStr, {
    align: "right",
    bold: true,
    double: fitsDouble(totalStr),
    tall: !fitsDouble(totalStr),
  });

  if (order.status === "paid") {
    divider();
    text(`Pago em ${order.paymentMethod ? PAYMENT_LABELS[order.paymentMethod] : "—"}`, {
      align: "center",
      bold: true,
    });
  }

  if (order.notes?.trim()) {
    divider();
    text("Obs:", { bold: true });
    text(order.notes.trim());
  }

  divider();
  if (opts.footerText?.trim()) text(opts.footerText.trim(), { align: "center" });
  text("Não é documento fiscal", { align: "center" });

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
