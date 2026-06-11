import { forwardRef } from "react";
import type { Order, Settings } from "@/lib/types";
import { PAYMENT_LABELS } from "@/lib/types";
import { formatBRL } from "@/lib/storage";

interface Props {
  order: Order;
  settings: Settings;
}

const WIDTH = 32; // chars per line (58mm thermal ~ 32 cols)

function divider() {
  return "-".repeat(WIDTH);
}

function center(text: string) {
  const t = text.trim();
  if (t.length >= WIDTH) return t;
  const pad = Math.floor((WIDTH - t.length) / 2);
  return " ".repeat(pad) + t;
}

function twoCols(left: string, right: string) {
  const space = Math.max(1, WIDTH - left.length - right.length);
  if (left.length + right.length >= WIDTH) {
    return left + "\n" + " ".repeat(Math.max(0, WIDTH - right.length)) + right;
  }
  return left + " ".repeat(space) + right;
}

function buildReceiptText(order: Order, settings: Settings): string {
  const date = new Date(order.createdAt);
  const lines: string[] = [];

  lines.push(center(settings.storeName));
  lines.push(
    center(
      `${date.toLocaleDateString("pt-BR")} ${date.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })}`,
    ),
  );
  lines.push(center(`COMANDA #${order.number}`));
  lines.push(divider());

  if (order.customerName) {
    lines.push(`Cliente: ${order.customerName}`);
    lines.push(divider());
  }

  if (order.whatsappText) {
    lines.push("Pedido original:");
    lines.push(order.whatsappText.trim());
    lines.push(divider());
  }

  lines.push("Resumo do pedido:");
  for (const it of order.items) {
    lines.push(`${it.qty}x ${it.name} - ${formatBRL(it.unitPrice)}`);
    if (it.notes) lines.push(`   obs: ${it.notes}`);
  }
  lines.push(divider());

  lines.push(twoCols("TOTAL:", formatBRL(order.total)));

  if (order.paymentMethod) {
    lines.push(`Pagto: ${PAYMENT_LABELS[order.paymentMethod]}`);
  }

  if (order.notes) {
    lines.push(divider());
    lines.push("Obs:");
    lines.push(order.notes);
  }

  if (settings.footerText) {
    lines.push(divider());
    lines.push(center(settings.footerText));
  }

  lines.push("");
  lines.push("");
  return lines.join("\n");
}

export const Receipt = forwardRef<HTMLDivElement, Props>(({ order, settings }, ref) => {
  const text = buildReceiptText(order, settings);
  return (
    <div ref={ref} className="print-receipt">
      <pre
        style={{
          fontFamily: "'Courier New', monospace",
          fontSize: 14,
          fontWeight: 700,
          color: "#000",
          background: "#fff",
          margin: 0,
          padding: "2mm",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          lineHeight: 1.35,
        }}
      >
        {text}
      </pre>
    </div>
  );
});
Receipt.displayName = "Receipt";
