/**
 * Fila de impressão: os pedidos de impressão (de qualquer dispositivo) são
 * enfileirados e impressos um de cada vez pelo computador-servidor. O
 * resultado é avisado a todos os dispositivos (evento "print").
 */
import type { Order, PrintJob, PrinterSettings } from "../../src/lib/types";
import { buildReceipt, columnsFor } from "../../src/lib/receipt";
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

  /** Bytes ESC/POS da comanda (todas as vias). */
  render(order: Order, printer: PrinterSettings, title?: string): Buffer {
    const settings = this.store.getSettings();
    const logo = printer.printLogo ? this.store.getLogoRaster() : undefined;
    const lines = buildReceipt(order, {
      storeName: settings.storeName,
      footerText: settings.footerText,
      columns: columnsFor(printer.paperWidth),
      showLogo: !!logo,
      printWhatsappText: printer.printWhatsappText,
      title,
    });
    const one = renderEscPos(lines, printer, logo);
    const copies = Math.min(Math.max(printer.copies || 1, 1), 5);
    return Buffer.concat(Array.from({ length: copies }, () => one));
  }

  private enqueue(
    meta: Pick<PrintJob, "orderId" | "orderNumber" | "deviceId">,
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

  printOrder(order: Order, deviceId?: string): Promise<PrintJob> {
    const printer = this.store.getSettings().printer;
    return this.enqueue({ orderId: order.id, orderNumber: order.number, deviceId }, () =>
      sendToPrinter(printer, this.render(order, printer)),
    );
  }

  /** Imprime um recibo de teste com a configuração informada (ainda não salva). */
  printTest(printer: PrinterSettings, deviceId?: string): Promise<PrintJob> {
    return this.enqueue({ deviceId }, () =>
      sendToPrinter(
        printer,
        this.render(testOrder(), { ...printer, copies: 1 }, "TESTE DE IMPRESSÃO"),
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
      { id: "1", name: "Açaí 500ml com granola", qty: 2, unitPrice: 17 },
      { id: "2", name: "Água de coco", qty: 1, unitPrice: 6.5, notes: "bem gelada" },
    ],
    notes: "Acentuação: ç ã õ á é í ó ú â ê ô à Ç Ã É",
    total: 40.5,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
}
