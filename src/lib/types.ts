export type PaymentMethod = "pix" | "card" | "cash";
export type OrderStatus = "pending" | "paid" | "cancelled";

export interface Product {
  id: string;
  name: string; // ex: "Prato feito"
  price: number; // 0 + custom = preço definido na hora
  custom?: boolean;
  category?: string; // ex: "Pratos", "Bebidas"
  /** preparado na cozinha: ao ser lançado numa comanda, sai impresso no pedido */
  kitchen?: boolean;
  /** nome na conferência em inglês (opcional; sem ele, usa o nome normal) */
  nameEn?: string;
  /** vendido por peso (self service): `price` é o preço do kg e o peso é pedido ao lançar */
  byWeight?: boolean;
  // ---- cardápio digital (página para os clientes) ----
  /** texto curto abaixo do nome (ingredientes, porção...) */
  description?: string;
  descriptionEn?: string;
  /** id da foto (servida em /cardapio/img/<id>) */
  photo?: string;
  /** não aparece no cardápio digital (continua no lançamento) */
  menuHidden?: boolean;
}

export interface OrderItem {
  id: string;
  productId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  notes?: string;
  /** vai para a cozinha (sai no pedido impresso) */
  kitchen?: boolean;
  /** quando foi lançado na comanda e por qual aparelho */
  addedAt?: string;
  addedBy?: string;
  /** veio de outra comanda numa mescla (número dela) */
  mergedFrom?: number;
  /**
   * item pesado (self service): cada prato é um item com qty 1 e
   * unitPrice = peso × preço do kg (arredondado em centavos)
   */
  weightKg?: number;
  pricePerKg?: number;
}

/** Referência a outra comanda envolvida numa mescla. */
export interface MergeRef {
  id: string;
  number: number;
  customerName?: string;
  /** consumo que foi junto (sem taxa de serviço) */
  total: number;
  at: string;
  by?: string;
}

/** Linha de um pedido da cozinha: item novo, cancelado ou com observação alterada. */
export interface KitchenLine {
  kind: "add" | "cancel" | "change";
  name: string;
  qty: number;
  notes?: string;
  /** item pesado: sai o peso no lugar da quantidade */
  weightKg?: number;
}

/** Pedido enviado para a cozinha (cada lançamento com itens de cozinha gera um). */
export interface KitchenTicket {
  /** 1, 2, 3... dentro da comanda */
  n: number;
  at: string;
  by?: string;
  lines: KitchenLine[];
}

/**
 * Comanda: a conta aberta de um cliente/hóspede. Recebe itens a qualquer momento
 * até ser fechada (paga) ou cancelada.
 */
export interface Order {
  id: string;
  number: number;
  customerName?: string;
  /** só em comandas da versão antiga */
  whatsappText?: string;
  items: OrderItem[];
  notes?: string;
  /** consumo (soma dos itens), sem a taxa de serviço */
  total: number;
  status: OrderStatus;
  paymentMethod?: PaymentMethod;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  paidAt?: string;
  createdBy?: string; // nome do dispositivo que abriu
  /** pedidos já enviados para a cozinha */
  tickets?: KitchenTicket[];
  /** taxa de serviço cobrada no fechamento (% e valor) */
  serviceRate?: number;
  serviceFee?: number;
  /** esta comanda foi mesclada (juntada) em outra: os itens estão lá */
  mergedInto?: MergeRef;
  /**
   * cópia do que esta comanda tinha quando foi mesclada (só para consulta:
   * não entra em somas nem relatórios — quem cobra é a comanda de destino)
   */
  mergedItems?: OrderItem[];
  mergedTotal?: number;
  /** comandas que foram mescladas nesta */
  mergedFrom?: MergeRef[];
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
  /** imprime o pedido da cozinha assim que itens de cozinha são lançados */
  kitchenAuto: boolean;
  copies: number;
  printLogo: boolean;
  cut: boolean;
}

export interface Settings {
  storeName: string;
  footerText: string;
  /** texto no fim da conferência em inglês */
  footerTextEn: string;
  /** matiz (0-360) da cor principal do tema */
  themeHue: number;
  products: Product[];
  printer: PrinterSettings;
  /** taxa de serviço sugerida no fechamento da conta, em % (0 = não cobra) */
  serviceRate: number;
  setupDone: boolean;
  /** cardápio digital: página pública para os clientes (/cardapio) */
  menu: DigitalMenu;
  // ---- campos derivados (somente leitura, calculados pelo servidor) ----
  nextOrderNumber: number;
  logoVersion: number; // 0 = sem logo
  pinEnabled: boolean;
}

/** Campos que podem ser enviados em PUT /api/settings */
export type SettingsPatch = Partial<
  Pick<
    Settings,
    | "storeName"
    | "footerText"
    | "footerTextEn"
    | "themeHue"
    | "products"
    | "serviceRate"
    | "setupDone"
    | "nextOrderNumber"
  >
> & { printer?: Partial<PrinterSettings>; menu?: DigitalMenuPatch };

/** Alteração do cardápio digital: null apaga o campo (ex.: tirar o banner). */
export type DigitalMenuPatch = { [K in keyof DigitalMenu]?: DigitalMenu[K] | null };

/** Configuração da página pública do cardápio (os pratos vêm de `products`). */
export interface DigitalMenu {
  /** desligado: /cardapio mostra "cardápio indisponível" */
  enabled: boolean;
  /** id da imagem do topo (servida em /cardapio/img/<id>) */
  banner?: string;
  /** linha abaixo do nome, ex.: "Restaurante · Cozinha caiçara" */
  subtitle: string;
  subtitleEn?: string;
  /** horário, endereço, telefone... */
  info: string;
  infoEn?: string;
  /** nome das categorias em inglês (chave = nome em português) */
  categoriesEn: Record<string, string>;
  /** ordem das categorias na página (as que não estão aqui vão no fim) */
  categoryOrder: string[];
  /** foto de capa de cada categoria (chave = nome da categoria; valor = id da imagem) */
  categoryPhotos: Record<string, string>;
  /** endereço do cardápio publicado na internet (o QR code aponta para ele) */
  publicUrl?: string;
  /** Wi-Fi dos clientes, impresso no cartão com o QR code */
  wifiName?: string;
  wifiPassword?: string;
}

export const DEFAULT_MENU: DigitalMenu = {
  enabled: true,
  subtitle: "",
  info: "",
  categoriesEn: {},
  categoryOrder: [],
  categoryPhotos: {},
};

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

/** Senha do administrador (protege o Dashboard e o backup) */
export interface AdminStatus {
  /** existe senha definida */
  enabled: boolean;
  /** liberado neste aparelho agora (sem senha definida, sempre true) */
  unlocked: boolean;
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

/** Números de um período (consumo, sem a taxa de serviço). */
export interface InsightsSummary {
  revenue: number;
  orders: number;
  avgTicket: number;
  /** unidades vendidas (cada prato pesado conta 1) */
  items: number;
}

/** Desempenho de um produto no período, comparado ao período anterior. */
export interface ProductInsight {
  /** id do produto, ou "n:<nome>" para itens sem produto */
  key: string;
  name: string;
  category: string;
  qty: number;
  revenue: number;
  /** comandas em que apareceu */
  orders: number;
  /** % do faturamento do período */
  share: number;
  /** curva ABC: A = os que fazem 80% do faturamento, B = os próximos 15%, C = o resto */
  abc: "A" | "B" | "C";
  prevQty: number;
  prevRevenue: number;
  /** itens pesados: total de kg */
  kg?: number;
}

export interface Insights {
  from: string;
  to: string;
  /** período anterior, do mesmo tamanho, para comparar */
  prevFrom: string;
  prevTo: string;
  days: number;
  summary: InsightsSummary;
  prev: InsightsSummary;
  /** do maior para o menor faturamento */
  products: ProductInsight[];
  /** itens do cardápio que não venderam no período (com a última venda, se houver) */
  unsold: { id: string; name: string; category: string; price: number; lastSold?: string }[];
  categories: { name: string; revenue: number; qty: number; share: number }[];
  /** 0 = domingo; média por dia = revenue / days */
  byWeekday: { day: number; revenue: number; orders: number; days: number }[];
  /** pela hora em que os itens foram lançados */
  byHour: { hour: number; qty: number; revenue: number }[];
  byPayment: { method: PaymentMethod | null; name: string; revenue: number; orders: number }[];
  /** self service por kg */
  weight: { kg: number; plates: number; revenue: number } | null;
}

export type TipsGroup = "day" | "week" | "month";

/** Gorjetas (taxa de serviço) de um dia, semana ou mês. */
export interface TipsBucket {
  /** "2026-12-08" (dia), segunda-feira da semana, ou "2026-12" (mês) */
  key: string;
  /** primeiro e último dia do grupo dentro do período (YYYY-MM-DD) */
  start: string;
  end: string;
  /** soma das gorjetas pagas */
  tips: number;
  /** contas pagas com a taxa (aceitaram) */
  accepted: number;
  /** contas pagas sem a taxa (recusaram) */
  declined: number;
  /** consumo das contas que pagaram a taxa (a base da gorjeta) */
  base: number;
}

/** Conta paga sem registro de taxa (paga antes de o sistema guardar isso). */
export interface UnmarkedOrder {
  id: string;
  number: number;
  customerName?: string;
  total: number;
  paidAt: string;
}

/** Relatório de gorjetas entre duas datas (inclusive), por dia, semana ou mês. */
export interface TipsReport {
  from: string;
  to: string;
  group: TipsGroup;
  /** dia da primeira conta paga */
  firstDay: string;
  tips: number;
  accepted: number;
  declined: number;
  base: number;
  /** contas pagas sem registro da taxa, no período */
  unknown: number;
  /** as primeiras delas, para marcar se pagaram ou não */
  unmarked: UnmarkedOrder[];
  byPayment: { method: PaymentMethod | null; name: string; tips: number; count: number }[];
  buckets: TipsBucket[];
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
  /** endereço fixo (nome .local), que não muda se o IP mudar */
  mdnsUrl?: string;
  /** mesmos endereços de `urls`, com a placa de rede de cada um */
  networks?: {
    url: string;
    name: string;
    kind: "wifi" | "ethernet" | "tethering" | "vpn" | "other";
  }[];
  hostname: string;
  dataDir: string;
  platform: string;
}

/** Os dois tipos de impressão: pedido para a cozinha e conferência da conta. */
export type PrintKind = "pedido" | "conferencia";

export interface PrintJob {
  id: string;
  kind?: PrintKind | "teste";
  orderId?: string;
  orderNumber?: number;
  /** número do pedido da cozinha dentro da comanda */
  ticket?: number;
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
      /** preenchido quando uma comanda é aberta */
      created?: { number: number; deviceId: string; deviceName: string; customerName?: string };
      /** preenchido quando itens são lançados numa comanda aberta */
      launched?: {
        number: number;
        deviceId: string;
        deviceName: string;
        customerName?: string;
        count: number;
      };
      /** preenchido quando uma comanda é mesclada em outra */
      merged?: { from: number; to: number; deviceId: string; deviceName: string };
    }
  | { type: "settings" }
  | { type: "devices"; devices: DeviceInfo[] }
  | { type: "print"; job: PrintJob }
  | { type: "reset" }
  /** sinal de vida a cada 15s: se parar de chegar, o aparelho reconecta sozinho */
  | { type: "ping" };

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: "PIX",
  card: "Cartão",
  cash: "Espécie",
};

/** Idioma da conferência (a conta entregue ao hóspede). */
export type BillLang = "pt" | "en";

export const PAYMENT_LABELS_EN: Record<PaymentMethod, string> = {
  pix: "PIX",
  card: "Card",
  cash: "Cash",
};

export const DEFAULT_FOOTER_EN = "Thank you for your visit!";

export const DEFAULT_PRINTER: PrinterSettings = {
  type: "none",
  host: "",
  port: 9100,
  name: "",
  path: "",
  paperWidth: 58,
  encoding: "cp850",
  kitchenAuto: true,
  copies: 1,
  printLogo: true,
  cut: true,
};

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: "p1",
    name: "Prato feito",
    nameEn: "Set meal",
    price: 25,
    category: "Pratos",
    kitchen: true,
  },
  {
    id: "p2",
    name: "Prato executivo",
    nameEn: "Executive meal",
    price: 32,
    category: "Pratos",
    kitchen: true,
  },
  {
    id: "p3",
    name: "Filé à parmegiana",
    nameEn: "Beef parmigiana",
    price: 45,
    category: "Pratos",
    kitchen: true,
  },
  {
    id: "p4",
    name: "Batata frita",
    nameEn: "French fries",
    price: 18,
    category: "Porções",
    kitchen: true,
  },
  { id: "p5", name: "Refrigerante lata", nameEn: "Soda (can)", price: 6, category: "Bebidas" },
  { id: "p6", name: "Suco natural", nameEn: "Fresh juice", price: 9, category: "Bebidas" },
  { id: "p7", name: "Água mineral", nameEn: "Mineral water", price: 4, category: "Bebidas" },
  { id: "p8", name: "Pudim", nameEn: "Brazilian flan", price: 10, category: "Sobremesas" },
  { id: "p9", name: "Personalizado", nameEn: "Other", price: 0, custom: true },
];

export const DEFAULT_SERVICE_RATE = 10;

/** Valores da conta: consumo, taxa de serviço e total a pagar. */
export function billOf(order: Pick<Order, "total" | "status" | "serviceRate">, rate: number) {
  const r = order.status === "paid" ? (order.serviceRate ?? 0) : rate;
  const cents = (n: number) => Math.round(n * 100) / 100;
  const fee = cents((order.total * r) / 100);
  return { subtotal: order.total, rate: r, fee, total: cents(order.total + fee) };
}
