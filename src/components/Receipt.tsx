import { forwardRef } from "react";
import type { BillLang, KitchenTicket, Order, Settings } from "@/lib/types";
import { buildBill, buildKitchenTicket, columnsFor, type ReceiptLine } from "@/lib/receipt";

interface LinesProps {
  lines: ReceiptLine[];
  columns: number;
  logoVersion: number;
}

/**
 * Desenha as linhas de impressão como a impressora térmica imprime. Também é
 * usado na impressão pela janela do navegador (quando não há impressora
 * configurada no servidor).
 */
export const ReceiptLines = forwardRef<HTMLDivElement, LinesProps>(
  ({ lines, columns, logoVersion }, ref) => (
    <div ref={ref} className="print-receipt" style={{ containerType: "inline-size" }}>
      <div
        style={{
          fontFamily: "'Courier New', ui-monospace, monospace",
          // cabe sempre na largura disponível (Courier: ~0,6em por caractere)
          fontSize: `min(13px, calc(100cqw / ${(columns * 0.61).toFixed(2)}))`,
          fontWeight: 700,
          color: "#000",
          background: "#fff",
          width: `${columns}ch`,
          maxWidth: "100%",
          margin: "0 auto",
          lineHeight: 1.35,
          whiteSpace: "pre",
          overflow: "hidden",
        }}
      >
        {lines.map((l, i) => {
          if (l.kind === "logo")
            return (
              <div key={i} style={{ textAlign: "center", padding: "2px 0 4px" }}>
                <img
                  src={`/api/logo?v=${logoVersion}`}
                  alt=""
                  style={{
                    maxHeight: 64,
                    maxWidth: "60%",
                    display: "inline-block",
                    filter: "grayscale(1) contrast(1.4)",
                  }}
                />
              </div>
            );
          if (l.kind === "divider") return <div key={i}>{"-".repeat(columns)}</div>;
          if (l.kind === "feed") return <div key={i} style={{ height: "1em" }} />;
          return (
            <div
              key={i}
              style={{
                textAlign: l.align,
                fontWeight: l.bold ? 800 : 500,
                fontSize: l.double ? "2em" : undefined,
                lineHeight: l.double ? 1.15 : l.tall ? 2.2 : undefined,
                transform: l.tall ? "scaleY(1.8)" : undefined,
              }}
            >
              {l.text || " "}
            </div>
          );
        })}
      </div>
    </div>
  ),
);
ReceiptLines.displayName = "ReceiptLines";

/** Prévia da CONFERÊNCIA (a conta). */
export function BillPreview({
  order,
  settings,
  serviceRate,
  title,
  lang,
}: {
  order: Order;
  settings: Settings;
  serviceRate?: number;
  title?: string;
  lang?: BillLang;
}) {
  const p = settings.printer;
  const columns = columnsFor(p.paperWidth);
  const lines = buildBill(order, {
    storeName: settings.storeName,
    footerText: settings.footerText,
    columns,
    showLogo: p.printLogo && settings.logoVersion > 0,
    serviceRate: serviceRate ?? settings.serviceRate,
    title,
    lang,
    footerTextEn: settings.footerTextEn,
    products: settings.products,
  });
  return <ReceiptLines lines={lines} columns={columns} logoVersion={settings.logoVersion} />;
}

/** Prévia de um PEDIDO da cozinha. */
export function TicketPreview({
  order,
  ticket,
  settings,
}: {
  order: Pick<Order, "number" | "customerName" | "notes">;
  ticket: KitchenTicket;
  settings: Settings;
}) {
  const columns = columnsFor(settings.printer.paperWidth);
  const lines = buildKitchenTicket(order, ticket, { columns });
  return <ReceiptLines lines={lines} columns={columns} logoVersion={settings.logoVersion} />;
}
