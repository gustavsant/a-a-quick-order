/**
 * Fila de impressão: os pedidos de impressão (de qualquer dispositivo) são
 * enfileirados e impressos um de cada vez pelo computador-servidor. O
 * resultado é avisado a todos os dispositivos (evento "print").
 */
import type {
  BillLang,
  KitchenTicket,
  Order,
  PrintJob,
  PrinterSettings,
} from "../../src/lib/types";
import { buildBill, buildKitchenTicket, columnsFor, type ReceiptLine } from "../../src/lib/receipt";
import { uid } from "../../src/lib/format";
import type { Store } from "../db";
import type { EventHub } from "../events";
import { renderEscPos } from "./escpos";
import { isPrinterConfigured, sendToPrinter } from "./transports";

export class PrintQueue {
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private store: Store,
    private hub: EventHub,
  ) {}

  isConfigured(): boolean {
    return isPrinterConfigured(this.store.getSettings().printer);
  }

  /** Pedido da cozinha sai sozinho quando itens de cozinha são lançados? */
  kitchenAuto(): boolean {
    return this.isConfigured() && this.store.getSettings().printer.kitchenAuto !== false;
  }

  /** Bytes ESC/POS (todas as vias). */
  private bytes(lines: ReceiptLine[], printer: PrinterSettings, withLogo: boolean): Buffer {
    const logo = withLogo && printer.printLogo ? this.store.getLogoRaster() : undefined;
    const one = renderEscPos(lines, printer, logo);
    const copies = Math.min(Math.max(printer.copies || 1, 1), 5);
    return Buffer.concat(Array.from({ length: copies }, () => one));
  }

  private billLines(
    order: Order,
    printer: PrinterSettings,
    opts: { title?: string; serviceRate?: number; lang?: BillLang } = {},
  ) {
    const settings = this.store.getSettings();
    return buildBill(order, {
      storeName: settings.storeName,
      footerText: settings.footerText,
      footerTextEn: settings.footerTextEn,
      products: settings.products,
      columns: columnsFor(printer.paperWidth),
      showLogo: printer.printLogo && !!this.store.getLogoRaster(),
      serviceRate: opts.serviceRate ?? settings.serviceRate,
      title: opts.title,
      lang: opts.lang,
    });
  }

  private enqueue(
    meta: Omit<PrintJob, "id" | "status" | "error">,
    task: () => Promise<void>,
  ): Promise<PrintJob> {
    const run = async (): Promise<PrintJob> => {
      const job: PrintJob = { id: uid(), status: "done", ...meta };
      try {
        await task();
      } catch (e) {
        job.status = "error";
        job.error = e instanceof Error ? e.message : String(e);
        console.error(`[impressora] ${job.error}`);
      }
      this.hub.broadcast({ type: "print", job });
      return job;
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    return p;
  }

  /** CONFERÊNCIA (a conta). */
  printBill(
    order: Order,
    deviceId?: string,
    serviceRate?: number,
    lang?: BillLang,
  ): Promise<PrintJob> {
    const printer = this.store.getSettings().printer;
    return this.enqueue(
      { kind: "conferencia", orderId: order.id, orderNumber: order.number, deviceId },
      () =>
        sendToPrinter(
          printer,
          this.bytes(this.billLines(order, printer, { serviceRate, lang }), printer, true),
        ),
    );
  }

  /** PEDIDO para a cozinha. */
  printKitchen(order: Order, ticket: KitchenTicket, deviceId?: string): Promise<PrintJob> {
    const printer = this.store.getSettings().printer;
    const lines = buildKitchenTicket(order, ticket, { columns: columnsFor(printer.paperWidth) });
    return this.enqueue(
      {
        kind: "pedido",
        orderId: order.id,
        orderNumber: order.number,
        ticket: ticket.n,
        deviceId,
      },
      () => sendToPrinter(printer, this.bytes(lines, printer, false)),
    );
  }

  /** Imprime uma conferência de teste com a configuração informada (ainda não salva). */
  printTest(printer: PrinterSettings, deviceId?: string): Promise<PrintJob> {
    return this.enqueue({ kind: "teste", deviceId }, () =>
      sendToPrinter(
        printer,
        this.bytes(
          this.billLines(testOrder(), printer, { title: "TESTE DE IMPRESSÃO" }),
          { ...printer, copies: 1 },
          true,
        ),
      ),
    );
  }
}

export function testOrder(): Order {
  const now = new Date().toISOString();
  return {
    id: "teste",
    number: 0,
    customerName: "Cliente Teste",
    items: [
      { id: "1", name: "Prato executivo", qty: 2, unitPrice: 17 },
      { id: "2", name: "Suco de laranja", qty: 1, unitPrice: 6.5 },
    ],
    notes: "Acentuação: ç ã õ á é í ó ú â ê ô à Ç Ã É",
    total: 40.5,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
}
