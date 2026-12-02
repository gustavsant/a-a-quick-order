export type PaymentMethod = "pix" | "card" | "cash";
export type OrderStatus = "pending" | "paid" | "cancelled";

export interface Product {
  id: string;
  name: string; // ex: "Prato feito"
  price: number; // 0 + custom = preço definido na hora
  custom?: boolean;
  category?: string; // ex: "Pratos", "Bebidas"
}

export interface OrderItem {
  id: string;
  productId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  notes?: string;
}

export interface Order {
  id: string;
  number: number;
  customerName?: string;
  whatsappText?: string;
  items: OrderItem[];
  notes?: string;
  total: number;
  status: OrderStatus;
  paymentMethod?: PaymentMethod;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  paidAt?: string;
  createdBy?: string; // nome do dispositivo que criou
}

export type PrinterType = "none" | "network" | "system" | "device";
export type PrinterEncoding = "cp850" | "cp860" | "ascii";

export interface PrinterSettings {
  type: PrinterType;
  /** network: IP/host da impressora (porta RAW 9100) */
  host: string;
  port: number;
  /** system: nome da impressora instalada no computador-servidor */
  name: string;
  /** device: caminho do dispositivo (ex: /dev/usb/lp0, \\.\COM3) */
  path: string;
  paperWidth: 58 | 80;
  encoding: PrinterEncoding;
  /** imprime toda comanda nova automaticamente, venha de qual dispositivo vier */
  autoPrint: boolean;
  copies: number;
  printLogo: boolean;
  printWhatsappText: boolean;
  cut: boolean;
}

export interface Settings {
  storeName: string;
  footerText: string;
  /** matiz (0-360) da cor principal do tema */
  themeHue: number;
  products: Product[];
  printer: PrinterSettings;
  setupDone: boolean;
  // ---- campos derivados (somente leitura, calculados pelo servidor) ----
  nextOrderNumber: number;
  logoVersion: number; // 0 = sem logo
  pinEnabled: boolean;
}

/** Campos que podem ser enviados em PUT /api/settings */
export type SettingsPatch = Partial<
  Pick<
    Settings,
    "storeName" | "footerText" | "themeHue" | "products" | "setupDone" | "nextOrderNumber"
  >
> & { printer?: Partial<PrinterSettings> };

export interface LogoRaster {
  width: number; // em pontos, múltiplo de 8
  height: number;
  data: string; // base64 — 1 bit por ponto, linha a linha (1 = preto)
}

export interface OrdersPage {
  orders: Order[];
  total: number; // quantidade que bate com o filtro
  sum: number; // soma dos totais que batem com o filtro
}

export interface Stats {
  today: number;
  week: number;
  month: number;
  range: number;
  count: number;
  byPayment: { name: string; value: number }[];
  byProduct: { name: string; value: number }[];
  byDay: { date: string; total: number }[];
}

export interface DeviceInfo {
  id: string;
  name: string;
  ip: string;
  connectedAt: string;
  isServer: boolean;
}

export interface ServerInfo {
  version: string;
  port: number;
  urls: string[]; // endereços na rede local para abrir nos celulares
  hostname: string;
  dataDir: string;
  platform: string;
}

export interface PrintJob {
  id: string;
  orderId?: string;
  orderNumber?: number;
  status: "done" | "error";
  error?: string;
  deviceId?: string;
}

/** Eventos enviados pelo servidor via SSE (/api/events) */
export type ServerEvent =
  | { type: "hello"; instanceId: string; devices: DeviceInfo[] }
  | {
      type: "orders";
      ids: string[];
      /** preenchido quando uma comanda nova é criada */
      created?: { number: number; deviceId: string; deviceName: string; total: number };
    }
  | { type: "settings" }
  | { type: "devices"; devices: DeviceInfo[] }
  | { type: "print"; job: PrintJob }
  | { type: "reset" };

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: "PIX",
  card: "Cartão",
  cash: "Espécie",
};

export const DEFAULT_PRINTER: PrinterSettings = {
  type: "none",
  host: "",
  port: 9100,
  name: "",
  path: "",
  paperWidth: 58,
  encoding: "cp850",
  autoPrint: false,
  copies: 1,
  printLogo: true,
  printWhatsappText: true,
  cut: true,
};

export const DEFAULT_PRODUCTS: Product[] = [
  { id: "p1", name: "Prato feito", price: 25, category: "Pratos" },
  { id: "p2", name: "Prato executivo", price: 32, category: "Pratos" },
  { id: "p3", name: "Marmitex", price: 22, category: "Pratos" },
  { id: "p4", name: "Filé à parmegiana", price: 45, category: "Pratos" },
  { id: "p5", name: "Refrigerante lata", price: 6, category: "Bebidas" },
  { id: "p6", name: "Suco natural", price: 9, category: "Bebidas" },
  { id: "p7", name: "Água mineral", price: 4, category: "Bebidas" },
  { id: "p8", name: "Pudim", price: 10, category: "Sobremesas" },
  { id: "p9", name: "Personalizado", price: 0, custom: true },
];
