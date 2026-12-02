import { forwardRef } from "react";
import type { Order, Settings } from "@/lib/types";
import { buildReceipt, columnsFor } from "@/lib/receipt";

interface Props {
  order: Order;
  settings: Settings;
  title?: string;
}

/**
 * Pré-visualização do recibo, idêntica ao que a impressora térmica imprime.
 * Também é usada na impressão pela janela do navegador (quando não há
 * impressora configurada no servidor).
 */
export const Receipt = forwardRef<HTMLDivElement, Props>(({ order, settings, title }, ref) => {
  const p = settings.printer;
  const columns = columnsFor(p.paperWidth);
  const showLogo = p.printLogo && settings.logoVersion > 0;
  const lines = buildReceipt(order, {
    storeName: settings.storeName,
    footerText: settings.footerText,
    columns,
    showLogo,
    printWhatsappText: p.printWhatsappText,
    title,
  });

  return (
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
                  src={`/api/logo?v=${settings.logoVersion}`}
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
                lineHeight: l.double ? 1.15 : undefined,
              }}
            >
              {l.text || " "}
            </div>
          );
        })}
      </div>
    </div>
  );
});
Receipt.displayName = "Receipt";
