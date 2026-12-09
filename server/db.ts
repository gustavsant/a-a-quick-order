/**
 * Banco de dados local da instância — um arquivo SQLite dentro da pasta de
 * dados (padrão: ./data/quick-order.db). Usa o SQLite embutido no Node
 * (node:sqlite), então não há nada nativo para compilar/instalar.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync, StatementSync } from "node:sqlite";
import {
  DEFAULT_MENU,
  DEFAULT_PRINTER,
  DEFAULT_PRODUCTS,
  DEFAULT_FOOTER_EN,
  DEFAULT_SERVICE_RATE,
  type KitchenLine,
  type KitchenTicket,
  type LogoRaster,
  type MergeRef,
  type Order,
  type OrderItem,
  type OrdersPage,
  type OrderStatus,
  type PaymentMethod,
  type Settings,
  type SettingsPatch,
  type Insights,
  type InsightsSummary,
  type ProductInsight,
  type Stats,
  type TipsBucket,
  type TipsGroup,
  type TipsReport,
  PAYMENT_LABELS,
} from "../src/lib/types";
import {
  localDateKey,
  monthKey,
  normalizeText,
  round2,
  round3,
  uid,
  weighedPrice,
} from "../src/lib/format";

type StoredSettings = Omit<Settings, "nextOrderNumber" | "logoVersion" | "pinEnabled">;

const DEFAULT_SETTINGS: StoredSettings = {
  storeName: "Meu Restaurante",
  footerText: "Obrigado pela preferência!",
  footerTextEn: DEFAULT_FOOTER_EN,
  themeHue: 20,
  products: DEFAULT_PRODUCTS,
  printer: DEFAULT_PRINTER,
  serviceRate: DEFAULT_SERVICE_RATE,
  setupDone: false,
  menu: DEFAULT_MENU,
};

/** Imagens do cardápio digital: só estes formatos, até 4 MB cada. */
export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];
export const MAX_MEDIA_BYTES = 4_000_000;

/** Confere os primeiros bytes: o conteúdo é mesmo a imagem que diz ser? */
function sniffImage(data: Buffer): MediaType | undefined {
  if (data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)
    return "image/jpeg";
  if (data.length > 8 && data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return "image/png";
  if (
    data.length > 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return "image/webp";
  return undefined;
}

export interface MediaFile {
  id: string;
  mime: MediaType;
  data: Buffer;
}

export interface OrderFilter {
  status?: OrderStatus | "all";
  q?: string;
  from?: string; // YYYY-MM-DD (data local do servidor)
  to?: string;
  limit?: number;
  offset?: number;
}

/** Item lançado numa comanda (o servidor completa horário, aparelho e cozinha). */
export interface ItemInput {
  /** gerado no aparelho: reenviar o mesmo lançamento não duplica o item */
  id?: string;
  productId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  notes?: string;
  kitchen?: boolean;
  /** item pesado (self service): o valor é calculado aqui, peso × preço do kg */
  weightKg?: number;
  pricePerKg?: number;
}

export interface NewOrderInput {
  id?: string;
  customerName?: string;
  notes?: string;
  items: ItemInput[];
}

export interface OrderPatch {
  customerName?: string | null;
  notes?: string | null;
}

export interface ItemPatch {
  qty?: number;
  notes?: string | null;
  unitPrice?: number;
  /** só para itens pesados: novo peso (o valor é recalculado) */
  weightKg?: number;
}

/** Resultado de uma alteração: a comanda e, se houver, o pedido gerado para a cozinha. */
export interface ChangeResult {
  order: Order;
  ticket?: KitchenTicket;
  /** false quando a requisição repetiu algo já gravado */
  changed: boolean;
}

export class NotFoundError extends Error {}

/** Pedido que não faz sentido (ex: mesclar uma comanda nela mesma). */
export class InvalidError extends Error {}

/** A comanda já foi fechada ou cancelada: não recebe mais itens. */
export class ClosedError extends Error {
  constructor(public current: Order) {
    super(
      current.mergedInto
        ? `A comanda #${current.number} foi mesclada na comanda #${current.mergedInto.number}`
        : current.status === "paid"
          ? `A comanda #${current.number} já foi fechada`
          : `A comanda #${current.number} foi cancelada`,
    );
  }
}

export interface MergeResult {
  /** comanda que foi encerrada (os itens saíram dela) */
  source: Order;
  /** comanda que ficou com tudo */
  target: Order;
}

export interface BackupFile {
  app: "quick-order";
  version: 1;
  exportedAt: string;
  settings: StoredSettings;
  orderCounter: number;
  logo: string | null;
  logoRaster: LogoRaster | null;
  orders: Order[];
  /** fotos do cardápio digital (base64); backups antigos não têm */
  media?: { id: string; mime: string; data: string }[];
}

/** Evita o aviso "SQLite is an experimental feature" no console. */
function silenceSqliteWarning() {
  const g = globalThis as { __qoWarnPatched?: boolean };
  if (g.__qoWarnPatched) return;
  g.__qoWarnPatched = true;
  const original = process.emitWarning.bind(process);
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const msg = typeof warning === "string" ? warning : warning?.message;
    if (msg && msg.includes("SQLite is an experimental feature")) return;
    return (original as (...a: unknown[]) => void)(warning, ...rest);
  }) as typeof process.emitWarning;
}

function dayStart(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getTime();
}

export class Store {
  readonly db: DatabaseSync;
  readonly dataDir: string;
  readonly file: string;
  private stmts = new Map<string, StatementSync>();

  constructor(dataDir: string, opts: { version?: string } = {}) {
    silenceSqliteWarning();
    const { DatabaseSync } = process.getBuiltinModule(
      "node:sqlite",
    ) as typeof import("node:sqlite");
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });
    this.file = path.join(dataDir, "quick-order.db");
    this.db = new DatabaseSync(this.file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        number INTEGER NOT NULL,
        status TEXT NOT NULL,
        customer_name TEXT,
        search TEXT NOT NULL DEFAULT '',
        total REAL NOT NULL,
        payment_method TEXT,
        created_ts INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        data TEXT NOT NULL,
        paid_ts INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_ts);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_ts);
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        device_name TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS media (
        id TEXT PRIMARY KEY,
        mime TEXT NOT NULL,
        data BLOB NOT NULL,
        created_ts INTEGER NOT NULL
      );
    `);
    if (opts.version) this.backupBeforeUpgrade(opts.version);
    this.migrate();
    if (!this.getMeta("instanceId")) this.setMeta("instanceId", uid());
    if (!this.getMeta("orderCounter")) this.setMeta("orderCounter", "1");
  }

  /**
   * Na primeira execução de uma versão nova, guarda uma cópia do banco como
   * estava antes (data/backups/antes-da-atualizacao-...db).
   */
  private backupBeforeUpgrade(version: string) {
    const prev = this.getMeta("appVersion");
    if (prev === version) return;
    const hasData = !!this.db.prepare("SELECT 1 FROM orders LIMIT 1").get() || !!prev;
    if (hasData) {
      try {
        this.snapshotTo(
          path.join(
            this.dataDir,
            "backups",
            `antes-da-atualizacao-${prev ?? "anterior"}-para-${version}-${localDateKey()}.db`,
          ),
        );
      } catch (e) {
        console.error("[backup] cópia antes da atualização falhou:", e);
      }
    }
    this.setMeta("appVersion", version);
  }

  /** Ajustes no banco de versões anteriores (só acrescenta, nunca apaga dados). */
  private migrate() {
    const cols = this.db.prepare("PRAGMA table_info(orders)").all() as { name: string }[];
    if (!cols.some((c) => c.name === "paid_ts")) {
      this.db.exec("ALTER TABLE orders ADD COLUMN paid_ts INTEGER");
      const rows = this.db.prepare("SELECT id, data FROM orders WHERE status = 'paid'").all() as {
        id: string;
        data: string;
      }[];
      const upd = this.db.prepare("UPDATE orders SET paid_ts = ? WHERE id = ?");
      for (const r of rows) {
        const o = JSON.parse(r.data) as Order;
        const t = new Date(o.paidAt ?? o.createdAt).getTime();
        upd.run(Number.isFinite(t) ? t : null, r.id);
      }
    }
    this.db.exec("CREATE INDEX IF NOT EXISTS idx_orders_paid ON orders(status, paid_ts)");
    this.recoverMergedSnapshots();
  }

  /**
   * A 2.3.0 não guardava, na comanda mesclada, o que ela tinha (ficava zerada).
   * Recupera da comanda de destino: os itens marcados "da #N" e o valor
   * registrado no momento da mescla.
   */
  private recoverMergedSnapshots() {
    const rows = this.db
      .prepare(
        `SELECT data FROM orders WHERE json_extract(data, '$.mergedInto') IS NOT NULL
           AND json_extract(data, '$.mergedTotal') IS NULL`,
      )
      .all() as { data: string }[];
    if (!rows.length) return;
    this.transaction(() => {
      for (const r of rows) {
        const o = this.rowToOrder(r);
        // segue a corrente (#2 → #1 → #3) até a comanda que ficou com tudo
        let dest = o.mergedInto ? this.getOrder(o.mergedInto.id) : undefined;
        for (let hops = 0; dest?.mergedInto && hops < 50; hops++)
          dest = this.getOrder(dest.mergedInto.id);
        const items = (dest?.items ?? []).filter((it) => it.mergedFrom === o.number);
        const ref = dest?.mergedFrom?.find((m) => m.id === o.id);
        this.writeOrder(
          { ...o, mergedItems: items, mergedTotal: ref?.total ?? Store.sum(items) },
          false,
        );
      }
    });
  }

  private stmt(sql: string): StatementSync {
    let s = this.stmts.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.stmts.set(sql, s);
    }
    return s;
  }

  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  // ---------------------------------------------------------------- meta
  getMeta(key: string): string | undefined {
    const row = this.stmt("SELECT value FROM meta WHERE key = ?").get(key) as
      { value: string } | undefined;
    return row?.value;
  }
  setMeta(key: string, value: string) {
    this.stmt(
      "INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(key, value);
  }
  deleteMeta(key: string) {
    this.stmt("DELETE FROM meta WHERE key = ?").run(key);
  }
  get instanceId(): string {
    return this.getMeta("instanceId")!;
  }

  // ------------------------------------------------------------ settings
  private storedSettings(): StoredSettings {
    let saved: Partial<StoredSettings> = {};
    try {
      saved = JSON.parse(this.getMeta("settings") ?? "{}");
    } catch {
      /* usa padrão */
    }
    // campos de versões antigas que não existem mais
    const {
      autoPrint: _a,
      printWhatsappText: _w,
      ...printer
    } = (saved.printer ?? {}) as Record<string, unknown>;
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      printer: { ...DEFAULT_PRINTER, ...printer },
      products: saved.products ?? DEFAULT_SETTINGS.products,
      serviceRate: saved.serviceRate ?? DEFAULT_SERVICE_RATE,
      footerTextEn: saved.footerTextEn ?? DEFAULT_FOOTER_EN,
      menu: { ...DEFAULT_MENU, ...(saved.menu ?? {}) },
    };
  }

  getSettings(): Settings {
    return {
      ...this.storedSettings(),
      nextOrderNumber: Number(this.getMeta("orderCounter") ?? 1),
      logoVersion: Number(this.getMeta("logoVersion") ?? 0),
      pinEnabled: !!this.getMeta("pinHash"),
    };
  }

  updateSettings(patch: SettingsPatch): Settings {
    this.transaction(() => {
      const cur = this.storedSettings();
      const { nextOrderNumber, printer, menu, ...rest } = patch;
      const next: StoredSettings = {
        ...cur,
        ...rest,
        printer: { ...cur.printer, ...(printer ?? {}) },
        menu: { ...cur.menu },
      };
      // null = apagar o campo (ex.: tirar o banner)
      for (const [k, v] of Object.entries(menu ?? {})) {
        const key = k as keyof typeof next.menu;
        if (v === null) delete next.menu[key];
        else (next.menu as unknown as Record<string, unknown>)[key] = v;
      }
      this.setMeta("settings", JSON.stringify(next));
      if (nextOrderNumber !== undefined) {
        this.setMeta("orderCounter", String(Math.max(1, Math.floor(nextOrderNumber))));
      }
    });
    return this.getSettings();
  }

  // ------------------------------------------------- imagens do cardápio
  /**
   * Guarda uma imagem e devolve o id (tirado do próprio conteúdo: a mesma
   * foto enviada duas vezes vira um registro só, e o endereço nunca muda).
   */
  putMedia(data: Buffer): MediaFile {
    if (data.length > MAX_MEDIA_BYTES) throw new InvalidError("Imagem grande demais (máx. 4 MB)");
    const mime = sniffImage(data);
    if (!mime) throw new InvalidError("Formato de imagem não aceito (use JPG, PNG ou WebP)");
    const id = crypto.createHash("sha256").update(data).digest("hex").slice(0, 24);
    this.stmt(
      "INSERT INTO media(id, mime, data, created_ts) VALUES(?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET created_ts = excluded.created_ts",
    ).run(id, mime, data, Date.now());
    return { id, mime, data };
  }

  hasMedia(id: string): boolean {
    return !!this.stmt("SELECT 1 FROM media WHERE id = ?").get(id);
  }

  getMedia(id: string): MediaFile | undefined {
    const row = this.stmt("SELECT id, mime, data FROM media WHERE id = ?").get(id) as
      { id: string; mime: MediaType; data: Uint8Array } | undefined;
    return row && { id: row.id, mime: row.mime, data: Buffer.from(row.data) };
  }

  /** Imagens usadas hoje: o banner, as capas das categorias e as fotos dos pratos. */
  usedMediaIds(): Set<string> {
    const s = this.storedSettings();
    const ids = new Set<string>();
    if (s.menu.banner) ids.add(s.menu.banner);
    for (const id of Object.values(s.menu.categoryPhotos ?? {})) if (id) ids.add(id);
    for (const p of s.products) if (p.photo) ids.add(p.photo);
    return ids;
  }

  /**
   * Apaga imagens que não são mais usadas. Só as com mais de um dia: uma foto
   * recém-enviada pode ainda não ter sido salva no cardápio.
   */
  pruneMedia(now = Date.now()): number {
    const used = this.usedMediaIds();
    const rows = this.stmt("SELECT id FROM media WHERE created_ts < ?").all(now - 86_400_000) as {
      id: string;
    }[];
    let removed = 0;
    for (const r of rows) {
      if (used.has(r.id)) continue;
      this.stmt("DELETE FROM media WHERE id = ?").run(r.id);
      removed++;
    }
    return removed;
  }

  // ---------------------------------------------------------------- logo
  getLogo(): { mime: string; data: Buffer } | undefined {
    const dataUrl = this.getMeta("logo");
    const m = dataUrl?.match(/^data:([^;,]+);base64,(.*)$/);
    if (!m) return undefined;
    return { mime: m[1], data: Buffer.from(m[2], "base64") };
  }
  getLogoRaster(): LogoRaster | undefined {
    const raw = this.getMeta("logoRaster");
    return raw ? (JSON.parse(raw) as LogoRaster) : undefined;
  }
  setLogo(dataUrl: string | null, raster: LogoRaster | null) {
    this.transaction(() => {
      if (dataUrl) {
        this.setMeta("logo", dataUrl);
        this.setMeta("logoVersion", String(Date.now()));
      } else {
        this.deleteMeta("logo");
        this.setMeta("logoVersion", "0");
      }
      if (raster && dataUrl) this.setMeta("logoRaster", JSON.stringify(raster));
      else this.deleteMeta("logoRaster");
    });
  }

  // -------------------------------------------------------------- orders
  private rowToOrder(row: { data: string }): Order {
    return JSON.parse(row.data) as Order;
  }

  private writeOrder(o: Order, insert: boolean) {
    const search = normalizeText(
      [
        o.customerName ?? "",
        String(o.number),
        ...o.items.map((i) => i.name),
        ...(o.mergedItems ?? []).map((i) => i.name),
      ].join(" "),
    );
    const paidTs = o.status === "paid" ? new Date(o.paidAt ?? o.updatedAt).getTime() : NaN;
    const params = [
      o.number,
      o.status,
      o.customerName ?? null,
      search,
      o.total,
      o.paymentMethod ?? null,
      new Date(o.createdAt).getTime(),
      o.updatedAt,
      JSON.stringify(o),
      Number.isFinite(paidTs) ? paidTs : null,
    ] as const;
    if (insert) {
      this.stmt(
        `INSERT INTO orders(number, status, customer_name, search, total, payment_method, created_ts, updated_at, data, paid_ts, id)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(...params, o.id);
    } else {
      this.stmt(
        `UPDATE orders SET number = ?, status = ?, customer_name = ?, search = ?, total = ?,
           payment_method = ?, created_ts = ?, updated_at = ?, data = ?, paid_ts = ? WHERE id = ?`,
      ).run(...params, o.id);
    }
  }

  getOrder(id: string): Order | undefined {
    const row = this.stmt("SELECT data FROM orders WHERE id = ?").get(id) as
      { data: string } | undefined;
    return row ? this.rowToOrder(row) : undefined;
  }

  listOrders(f: OrderFilter): OrdersPage {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (f.status && f.status !== "all") {
      where.push("status = ?");
      params.push(f.status);
    }
    if (f.q?.trim()) {
      where.push("search LIKE ?");
      params.push(`%${normalizeText(f.q).replace(/[%_]/g, "")}%`);
    }
    if (f.from) {
      where.push("created_ts >= ?");
      params.push(dayStart(f.from));
    }
    if (f.to) {
      where.push("created_ts < ?");
      params.push(dayStart(f.to) + 86_400_000);
    }
    const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const limit = Math.min(Math.max(f.limit ?? 100, 1), 1000);
    const offset = Math.max(f.offset ?? 0, 0);
    const agg = this.db
      .prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS s FROM orders ${w}`)
      .get(...params) as { n: number; s: number };
    const rows = this.db
      .prepare(`SELECT data FROM orders ${w} ORDER BY created_ts DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as { data: string }[];
    return { orders: rows.map((r) => this.rowToOrder(r)), total: agg.n, sum: round2(agg.s) };
  }

  /** Completa os itens lançados: cozinha (pelo cardápio), horário e aparelho. */
  private prepareItems(items: ItemInput[], at: string, by?: string): OrderItem[] {
    const products = new Map(this.storedSettings().products.map((p) => [p.id, p]));
    return items
      .filter((it) => it.qty > 0 && it.name.trim())
      .map((it) => {
        const product = it.productId ? products.get(it.productId) : undefined;
        const kitchen = product ? !!product.kitchen : !!it.kitchen;
        // pesado: um prato por item, valor = peso × preço do kg
        const kg = it.weightKg && it.weightKg > 0 ? round3(it.weightKg) : 0;
        const perKg = kg
          ? round2(Math.max(0, it.pricePerKg ?? (product?.byWeight ? product.price : it.unitPrice)))
          : 0;
        return {
          id: it.id || uid(),
          productId: it.productId || undefined,
          name: it.name.trim(),
          qty: kg ? 1 : Math.floor(it.qty),
          unitPrice: kg ? weighedPrice(kg, perKg) : round2(Math.max(0, it.unitPrice)),
          notes: it.notes?.trim() || undefined,
          ...(kg ? { weightKg: kg, pricePerKg: perKg } : {}),
          ...(kitchen ? { kitchen: true } : {}),
          addedAt: at,
          addedBy: by || undefined,
        };
      });
  }

  private static sum(items: OrderItem[]) {
    return round2(items.reduce((s, it) => s + it.qty * it.unitPrice, 0));
  }

  /** Registra um pedido para a cozinha na comanda (se houver o que mandar). */
  private static addTicket(o: Order, lines: KitchenLine[], at: string, by?: string) {
    if (!lines.length) return undefined;
    const ticket: KitchenTicket = { n: (o.tickets?.length ?? 0) + 1, at, by, lines };
    o.tickets = [...(o.tickets ?? []), ticket];
    return ticket;
  }

  private static kitchenLines(items: OrderItem[]): KitchenLine[] {
    return items
      .filter((it) => it.kitchen)
      .map((it) => ({
        kind: "add" as const,
        name: it.name,
        qty: it.qty,
        notes: it.notes,
        ...(it.weightKg ? { weightKg: it.weightKg } : {}),
      }));
  }

  private mustGet(id: string): Order {
    const o = this.getOrder(id);
    if (!o) throw new NotFoundError("Comanda não encontrada");
    return o;
  }

  /** Abre uma comanda (pode começar vazia). Itens de cozinha geram o 1º pedido. */
  createOrder(input: NewOrderInput, by?: string): ChangeResult {
    return this.transaction(() => {
      if (input.id) {
        const existing = this.getOrder(input.id);
        if (existing) return { order: existing, changed: false }; // reenvio (idempotente)
      }
      const number = Number(this.getMeta("orderCounter") ?? 1);
      this.setMeta("orderCounter", String(number + 1));
      const now = new Date().toISOString();
      const items = this.prepareItems(input.items, now, by);
      const order: Order = {
        id: input.id || uid(),
        number,
        customerName: input.customerName?.trim() || undefined,
        items,
        notes: input.notes?.trim() || undefined,
        total: Store.sum(items),
        status: "pending",
        createdAt: now,
        updatedAt: now,
        createdBy: by || undefined,
      };
      const ticket = Store.addTicket(order, Store.kitchenLines(items), now, by);
      this.writeOrder(order, true);
      return { order, ticket, changed: true };
    });
  }

  /** Lança mais itens numa comanda aberta. */
  addItems(id: string, input: ItemInput[], by?: string): ChangeResult {
    return this.transaction(() => {
      const cur = this.mustGet(id);
      if (cur.status !== "pending") throw new ClosedError(cur);
      const known = new Set(cur.items.map((it) => it.id));
      const fresh = input.filter((it) => !it.id || !known.has(it.id));
      if (!fresh.length) return { order: cur, changed: false };
      const now = new Date().toISOString();
      const added = this.prepareItems(fresh, now, by);
      const next: Order = { ...cur, items: [...cur.items, ...added], updatedAt: now };
      next.total = Store.sum(next.items);
      const ticket = Store.addTicket(next, Store.kitchenLines(added), now, by);
      this.writeOrder(next, false);
      return { order: next, ticket, changed: true };
    });
  }

  /**
   * Altera quantidade/observação/preço de um item (qtd 0 remove). Em itens de
   * cozinha, o que mudar vai para a cozinha: a mais, cancelado ou observação nova.
   */
  updateItem(id: string, itemId: string, patch: ItemPatch, by?: string): ChangeResult {
    return this.transaction(() => {
      const cur = this.mustGet(id);
      if (cur.status !== "pending") throw new ClosedError(cur);
      const old = cur.items.find((it) => it.id === itemId);
      if (!old) throw new NotFoundError("Item não encontrado (pode ter sido removido)");
      const item: OrderItem = { ...old };
      if (patch.qty !== undefined) item.qty = Math.max(0, Math.floor(patch.qty));
      if (patch.notes !== undefined) item.notes = patch.notes?.trim() || undefined;
      if (old.weightKg) {
        // pesado: é sempre 1 prato (0 remove); muda o peso e o valor acompanha
        item.qty = Math.min(item.qty, 1);
        if (patch.weightKg !== undefined && patch.weightKg > 0)
          item.weightKg = round3(patch.weightKg);
        item.unitPrice = weighedPrice(item.weightKg!, item.pricePerKg ?? 0);
      } else if (patch.unitPrice !== undefined) {
        item.unitPrice = round2(Math.max(0, patch.unitPrice));
      }
      const w = old.weightKg ? { weightKg: item.weightKg } : {};

      const lines: KitchenLine[] = [];
      if (old.kitchen) {
        const delta = item.qty - old.qty;
        if (delta > 0)
          lines.push({ kind: "add", name: item.name, qty: delta, notes: item.notes, ...w });
        else if (delta < 0)
          lines.push({
            kind: "cancel",
            name: old.name,
            qty: -delta,
            notes: old.notes,
            ...(old.weightKg ? { weightKg: old.weightKg } : {}),
          });
        // observação nova vale para o que continua no pedido
        if (item.qty > 0 && (item.notes ?? "") !== (old.notes ?? ""))
          lines.push({ kind: "change", name: item.name, qty: item.qty, notes: item.notes, ...w });
      }
      const unchanged =
        item.qty === old.qty &&
        item.notes === old.notes &&
        item.unitPrice === old.unitPrice &&
        item.weightKg === old.weightKg;
      if (unchanged) return { order: cur, changed: false };

      const now = new Date().toISOString();
      const items =
        item.qty > 0
          ? cur.items.map((it) => (it.id === itemId ? item : it))
          : cur.items.filter((it) => it.id !== itemId);
      const next: Order = { ...cur, items, total: Store.sum(items), updatedAt: now };
      const ticket = Store.addTicket(next, lines, now, by);
      this.writeOrder(next, false);
      return { order: next, ticket, changed: true };
    });
  }

  /** Nome do cliente/hóspede e observações gerais. */
  updateOrder(id: string, patch: OrderPatch): Order {
    return this.transaction(() => {
      const cur = this.mustGet(id);
      const next: Order = { ...cur, updatedAt: new Date().toISOString() };
      if (patch.customerName !== undefined)
        next.customerName = patch.customerName?.trim() || undefined;
      if (patch.notes !== undefined) next.notes = patch.notes?.trim() || undefined;
      this.writeOrder(next, false);
      return next;
    });
  }

  /** Fecha a conta: registra o pagamento e a taxa de serviço cobrada. */
  closeOrder(id: string, paymentMethod: PaymentMethod, serviceRate: number): Order {
    return this.transaction(() => {
      const cur = this.mustGet(id);
      if (cur.status !== "pending") throw new ClosedError(cur);
      const now = new Date().toISOString();
      const rate = Math.min(Math.max(serviceRate, 0), 100);
      const next: Order = {
        ...cur,
        status: "paid",
        paymentMethod,
        serviceRate: rate,
        serviceFee: round2((cur.total * rate) / 100),
        paidAt: now,
        updatedAt: now,
      };
      this.writeOrder(next, false);
      return next;
    });
  }

  /**
   * Mescla duas comandas abertas: todos os itens de `sourceId` passam para
   * `targetId` (marcados com o número de origem) e a origem é encerrada,
   * apontando para o destino. Nada vai para a cozinha: os pedidos já saíram.
   */
  mergeOrders(sourceId: string, targetId: string, by?: string): MergeResult {
    return this.transaction(() => {
      if (sourceId === targetId) throw new InvalidError("Escolha outra comanda para mesclar");
      const source = this.mustGet(sourceId);
      const target = this.mustGet(targetId);
      if (source.status !== "pending") throw new ClosedError(source);
      if (target.status !== "pending") throw new ClosedError(target);
      const now = new Date().toISOString();
      const ref = (o: Order): MergeRef => ({
        id: o.id,
        number: o.number,
        customerName: o.customerName,
        total: o.total,
        at: now,
        by: by || undefined,
      });

      // mantém a origem de itens que já vieram de outra mescla
      const moved = source.items.map((it) => ({
        ...it,
        mergedFrom: it.mergedFrom ?? source.number,
      }));
      const items = [...target.items, ...moved];
      const notes = [target.notes, source.notes && `#${source.number}: ${source.notes}`]
        .filter(Boolean)
        .join("\n");
      const nextTarget: Order = {
        ...target,
        items,
        total: Store.sum(items),
        notes: notes || undefined,
        mergedFrom: [...(target.mergedFrom ?? []), ...(source.mergedFrom ?? []), ref(source)],
        updatedAt: now,
      };
      const nextSource: Order = {
        ...source,
        status: "cancelled",
        items: [],
        total: 0,
        mergedInto: ref(nextTarget),
        mergedItems: source.items,
        mergedTotal: source.total,
        updatedAt: now,
      };
      delete nextSource.mergedFrom;
      this.writeOrder(nextTarget, false);
      this.writeOrder(nextSource, false);
      return { source: nextSource, target: nextTarget };
    });
  }

  /** Cancela uma comanda aberta, ou reabre uma fechada/cancelada. */
  setStatus(id: string, status: "cancelled" | "pending"): Order {
    return this.transaction(() => {
      const cur = this.mustGet(id);
      if (cur.status === status) return cur;
      if (status === "pending" && cur.mergedInto)
        throw new InvalidError(
          `Esta comanda foi mesclada na #${cur.mergedInto.number}: os itens estão lá.`,
        );
      if (status === "cancelled" && cur.status !== "pending") throw new ClosedError(cur);
      const next: Order = { ...cur, status, updatedAt: new Date().toISOString() };
      if (status === "pending") {
        delete next.paidAt;
        delete next.paymentMethod;
        delete next.serviceRate;
        delete next.serviceFee;
      }
      this.writeOrder(next, false);
      return next;
    });
  }

  deleteOrder(id: string): boolean {
    return Number(this.stmt("DELETE FROM orders WHERE id = ?").run(id).changes) > 0;
  }

  /**
   * Marca se o cliente pagou a taxa de serviço em contas já pagas — inclusive
   * as antigas, de antes de o sistema registrar a taxa. 0 = não pagou.
   */
  setServiceRate(ids: string[], serviceRate: number): Order[] {
    return this.transaction(() => {
      const rate = Math.min(Math.max(serviceRate, 0), 100);
      const out: Order[] = [];
      for (const id of ids) {
        const cur = this.mustGet(id);
        if (cur.status !== "paid") throw new InvalidError(`A comanda #${cur.number} não está paga`);
        if (cur.serviceRate === rate) {
          out.push(cur);
          continue;
        }
        const next: Order = {
          ...cur,
          serviceRate: rate,
          serviceFee: round2((cur.total * rate) / 100),
          updatedAt: new Date().toISOString(),
        };
        this.writeOrder(next, false);
        out.push(next);
      }
      return out;
    });
  }

  // --------------------------------------------------------------- stats
  /**
   * Gorjetas (taxa de serviço) das contas pagas entre `from` e `to`
   * (YYYY-MM-DD, inclusive), por dia, semana (segunda a domingo) ou mês.
   * Conta no dia em que a conta foi paga; aceitou = pagou com a taxa,
   * recusou = fechou sem a taxa.
   */
  tips(from: string, to: string, group: TipsGroup): TipsReport {
    const day = (k: string) => {
      const [y, m, d] = k.split("-").map(Number);
      return new Date(y, m - 1, d);
    };
    const start = day(from);
    const endExcl = day(to);
    endExcl.setDate(endExcl.getDate() + 1);

    const keyOf = (d: Date): string => {
      if (group === "day") return localDateKey(d);
      if (group === "month") return monthKey(d);
      const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
      return localDateKey(mon);
    };
    const buckets: TipsBucket[] = [];
    const byKey = new Map<string, TipsBucket>();
    for (let d = new Date(start); d < endExcl && buckets.length < 400; d.setDate(d.getDate() + 1)) {
      const k = keyOf(d);
      let b = byKey.get(k);
      if (!b) {
        b = {
          key: k,
          start: localDateKey(d),
          end: localDateKey(d),
          tips: 0,
          accepted: 0,
          declined: 0,
          base: 0,
        };
        byKey.set(k, b);
        buckets.push(b);
      }
      b.end = localDateKey(d);
    }
    const pay = new Map<PaymentMethod | null, { tips: number; count: number }>();
    let unknown = 0;
    const unmarked: TipsReport["unmarked"] = [];

    const rows = this.stmt(
      `SELECT id, number, paid_ts AS ts, total, payment_method AS m,
              json_extract(data, '$.customerName') AS customer,
              json_extract(data, '$.serviceRate') AS rate, json_extract(data, '$.serviceFee') AS fee
         FROM orders WHERE status = 'paid' AND paid_ts >= ? AND paid_ts < ?
        ORDER BY paid_ts DESC`,
    ).all(start.getTime(), endExcl.getTime()) as {
      id: string;
      number: number;
      ts: number;
      total: number;
      m: PaymentMethod | null;
      customer: string | null;
      rate: number | null;
      fee: number | null;
    }[];
    for (const r of rows) {
      const b = byKey.get(keyOf(new Date(r.ts)));
      if (!b) continue;
      if (r.rate === null) {
        unknown++; // paga antes de existir a taxa de serviço
        if (unmarked.length < 200)
          unmarked.push({
            id: r.id,
            number: r.number,
            customerName: r.customer ?? undefined,
            total: r.total,
            paidAt: new Date(r.ts).toISOString(),
          });
        continue;
      }
      const fee = r.fee ?? round2((r.total * r.rate) / 100);
      if (r.rate > 0 && fee > 0) {
        b.tips = round2(b.tips + fee);
        b.accepted++;
        b.base = round2(b.base + r.total);
        const p = pay.get(r.m) ?? { tips: 0, count: 0 };
        p.tips = round2(p.tips + fee);
        p.count++;
        pay.set(r.m, p);
      } else {
        b.declined++;
      }
    }

    const first = this.stmt(
      "SELECT MIN(paid_ts) AS ts FROM orders WHERE status = 'paid' AND paid_ts IS NOT NULL",
    ).get() as { ts: number | null };
    const sum = (k: "tips" | "base") => round2(buckets.reduce((s, b) => s + b[k], 0));
    return {
      from,
      to,
      group,
      firstDay: first.ts ? localDateKey(new Date(first.ts)) : localDateKey(),
      tips: sum("tips"),
      base: sum("base"),
      accepted: buckets.reduce((n, b) => n + b.accepted, 0),
      declined: buckets.reduce((n, b) => n + b.declined, 0),
      unknown,
      unmarked,
      byPayment: [...pay.entries()]
        .map(([method, v]) => ({
          method,
          name: method ? PAYMENT_LABELS[method] : "—",
          ...v,
        }))
        .sort((a, b) => b.tips - a.tips),
      buckets,
    };
  }

  /**
   * O que vende bem, o que sai pouco e quanto saiu por produto, das contas
   * pagas entre `from` e `to` (YYYY-MM-DD, inclusive), comparando com o período
   * anterior do mesmo tamanho. Valores de consumo (sem a taxa de serviço).
   */
  insights(from: string, to: string): Insights {
    const start = dayStart(from);
    const end = dayStart(to) + 86_400_000;
    const [fy, fm, fd] = from.split("-").map(Number);
    const days = Math.max(1, Math.round((end - start) / 86_400_000));
    const prevStartDate = new Date(fy, fm - 1, fd - days);
    const prevStart = prevStartDate.getTime();
    const prevTo = localDateKey(new Date(fy, fm - 1, fd - 1));

    const rows = this.stmt(
      "SELECT paid_ts AS ts, payment_method AS m, data FROM orders WHERE status = 'paid' AND paid_ts >= ? AND paid_ts < ?",
    ).all(prevStart, end) as { ts: number; m: PaymentMethod | null; data: string }[];

    const menu = new Map(this.storedSettings().products.map((p) => [p.id, p]));
    // produto do cardápio agrupa pelo id; preço livre ("Personalizado") e itens
    // antigos sem produto agrupam pelo nome digitado
    const menuOf = (it: OrderItem) => {
      const m = it.productId ? menu.get(it.productId) : undefined;
      return m && !m.custom ? m : undefined;
    };
    const keyOf = (it: OrderItem) =>
      menuOf(it) || (it.productId && !menu.has(it.productId))
        ? it.productId!
        : `n:${normalizeText(it.name)}`;
    const emptySummary = (): InsightsSummary => ({ revenue: 0, orders: 0, avgTicket: 0, items: 0 });
    const cur = emptySummary();
    const prev = emptySummary();
    const products = new Map<string, ProductInsight & { seen: Set<string> }>();
    const product = (it: OrderItem) => {
      const key = keyOf(it);
      let p = products.get(key);
      if (!p) {
        const m = menuOf(it);
        p = {
          key,
          name: m?.name.trim() || it.name,
          category: m?.category?.trim() || "",
          qty: 0,
          revenue: 0,
          orders: 0,
          share: 0,
          abc: "C",
          prevQty: 0,
          prevRevenue: 0,
          seen: new Set(),
        };
        products.set(key, p);
      }
      return p;
    };
    const weekday = Array.from({ length: 7 }, (_, day) => ({
      day,
      revenue: 0,
      orders: 0,
      days: 0,
    }));
    const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, qty: 0, revenue: 0 }));
    const pay = new Map<PaymentMethod | null, { revenue: number; orders: number }>();
    let weight: Insights["weight"] = null;

    for (const r of rows) {
      const o = JSON.parse(r.data) as Order;
      const isCur = r.ts >= start;
      const sum = isCur ? cur : prev;
      sum.orders++;
      sum.revenue += o.total;
      for (const it of o.items) {
        const value = it.qty * it.unitPrice;
        sum.items += it.qty;
        const p = product(it);
        if (!isCur) {
          p.prevQty += it.qty;
          p.prevRevenue += value;
          continue;
        }
        p.qty += it.qty;
        p.revenue += value;
        if (!p.seen.has(o.id)) {
          p.seen.add(o.id);
          p.orders++;
        }
        if (it.weightKg) {
          p.kg = round3((p.kg ?? 0) + it.weightKg);
          weight = weight ?? { kg: 0, plates: 0, revenue: 0 };
          weight.kg = round3(weight.kg + it.weightKg);
          weight.plates += it.qty;
          weight.revenue += value;
        }
        const h = new Date(it.addedAt ?? o.createdAt).getHours();
        hours[h].qty += it.qty;
        hours[h].revenue += value;
      }
      if (!isCur) continue;
      const wd = weekday[new Date(r.ts).getDay()];
      wd.revenue += o.total;
      wd.orders++;
      const pm = pay.get(r.m) ?? { revenue: 0, orders: 0 };
      pm.revenue += o.total;
      pm.orders++;
      pay.set(r.m, pm);
    }
    // quantas segundas, terças... cabem no período (para a média por dia da semana)
    for (let i = 0; i < days; i++) weekday[new Date(fy, fm - 1, fd + i).getDay()].days++;

    const fin = (s: InsightsSummary): InsightsSummary => ({
      revenue: round2(s.revenue),
      orders: s.orders,
      items: s.items,
      avgTicket: s.orders ? round2(s.revenue / s.orders) : 0,
    });
    const summary = fin(cur);
    const total = summary.revenue;

    // curva ABC pelo faturamento: A até 80% acumulado, B até 95%, C o resto
    const sold = [...products.values()]
      .filter((p) => p.qty > 0)
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty);
    let acc = 0;
    const list: ProductInsight[] = sold.map(({ seen: _seen, ...p }) => {
      const share = total ? (p.revenue / total) * 100 : 0;
      const abc = acc < 80 ? "A" : acc < 95 ? "B" : "C";
      acc += share;
      return {
        ...p,
        revenue: round2(p.revenue),
        prevRevenue: round2(p.prevRevenue),
        share: Math.round(share * 10) / 10,
        abc,
      };
    });

    const cats = new Map<string, { revenue: number; qty: number }>();
    for (const p of list) {
      const c = cats.get(p.category) ?? { revenue: 0, qty: 0 };
      c.revenue += p.revenue;
      c.qty += p.qty;
      cats.set(p.category, c);
    }

    // cardápio que não vendeu nada (preço livre fica de fora), com a última venda
    const soldKeys = new Set(list.map((p) => p.key));
    const unsoldMenu = [...menu.values()].filter(
      (p) => !p.custom && p.name.trim() && !soldKeys.has(p.id),
    );
    const last = new Map<string, number>();
    if (unsoldMenu.length) {
      const lastRows = this.stmt(
        `SELECT json_extract(j.value, '$.productId') AS pid, MAX(o.paid_ts) AS ts
           FROM orders o, json_each(o.data, '$.items') j
          WHERE o.status = 'paid' AND o.paid_ts < ? GROUP BY pid`,
      ).all(end) as { pid: string | null; ts: number }[];
      for (const r of lastRows) if (r.pid) last.set(r.pid, r.ts);
    }

    return {
      from,
      to,
      prevFrom: localDateKey(prevStartDate),
      prevTo,
      days,
      summary,
      prev: fin(prev),
      products: list,
      unsold: unsoldMenu.map((p) => ({
        id: p.id,
        name: p.name.trim(),
        category: p.category?.trim() || "",
        price: p.price,
        ...(last.has(p.id) ? { lastSold: new Date(last.get(p.id)!).toISOString() } : {}),
      })),
      categories: [...cats.entries()]
        .map(([name, c]) => ({
          name,
          revenue: round2(c.revenue),
          qty: c.qty,
          share: total ? Math.round((c.revenue / total) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.revenue - a.revenue),
      byWeekday: weekday.map((w) => ({ ...w, revenue: round2(w.revenue) })),
      byHour: hours.map((h) => ({ ...h, revenue: round2(h.revenue) })),
      byPayment: [...pay.entries()]
        .map(([method, v]) => ({
          method,
          name: method ? PAYMENT_LABELS[method] : "—",
          revenue: round2(v.revenue),
          orders: v.orders,
        }))
        .sort((a, b) => b.revenue - a.revenue),
      weight: weight && { ...weight, revenue: round2(weight.revenue) },
    };
  }

  stats(from: string, to: string): Stats {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const sumSince = (ts: number) =>
      round2(
        (
          this.stmt(
            "SELECT COALESCE(SUM(total), 0) AS s FROM orders WHERE status = 'paid' AND paid_ts >= ?",
          ).get(ts) as { s: number }
        ).s,
      );

    const fromTs = dayStart(from);
    const toTs = dayStart(to) + 86_400_000;
    // vendas contam no dia em que a conta foi paga
    const range = "status = 'paid' AND paid_ts >= ? AND paid_ts < ?";

    const agg = this.stmt(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS s FROM orders WHERE ${range}`,
    ).get(fromTs, toTs) as { n: number; s: number };

    const byPayment = (
      this.stmt(
        `SELECT payment_method AS m, SUM(total) AS v FROM orders WHERE ${range} GROUP BY payment_method ORDER BY v DESC`,
      ).all(fromTs, toTs) as { m: PaymentMethod | null; v: number }[]
    ).map((r) => ({ name: r.m ? PAYMENT_LABELS[r.m] : "—", value: round2(r.v) }));

    const byProduct = (
      this.stmt(
        `SELECT json_extract(j.value, '$.name') AS name, SUM(json_extract(j.value, '$.qty')) AS qty
         FROM orders o, json_each(o.data, '$.items') j
         WHERE o.status = 'paid' AND o.paid_ts >= ? AND o.paid_ts < ?
         GROUP BY name ORDER BY qty DESC LIMIT 8`,
      ).all(fromTs, toTs) as { name: string; qty: number }[]
    ).map((r) => ({ name: r.name, value: r.qty }));

    const rows = this.stmt(`SELECT paid_ts AS ts, total FROM orders WHERE ${range}`).all(
      fromTs,
      toTs,
    ) as { ts: number; total: number }[];
    const perDay = new Map<string, number>();
    for (const r of rows) {
      const k = localDateKey(new Date(r.ts));
      perDay.set(k, (perDay.get(k) ?? 0) + r.total);
    }
    // preenche os dias sem venda (para períodos de até ~3 meses)
    const days = Math.round((toTs - fromTs) / 86_400_000);
    if (days > 0 && days <= 93) {
      for (let i = 0; i < days; i++) {
        const d = new Date(fromTs);
        d.setDate(d.getDate() + i);
        const k = localDateKey(d);
        if (!perDay.has(k)) perDay.set(k, 0);
      }
    }
    const byDay = [...perDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, total]) => ({ date, total: round2(total) }));

    return {
      today: sumSince(todayStart),
      week: sumSince(weekStart),
      month: sumSince(monthStart),
      range: round2(agg.s),
      count: agg.n,
      byPayment,
      byProduct,
      byDay,
    };
  }

  // -------------------------------------------------------------- backup
  exportAll(): BackupFile {
    const rows = this.stmt("SELECT data FROM orders ORDER BY created_ts").all() as {
      data: string;
    }[];
    return {
      app: "quick-order",
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: this.storedSettings(),
      orderCounter: Number(this.getMeta("orderCounter") ?? 1),
      logo: this.getMeta("logo") ?? null,
      logoRaster: this.getLogoRaster() ?? null,
      orders: rows.map((r) => this.rowToOrder(r)),
      media: [...this.usedMediaIds()]
        .map((id) => this.getMedia(id))
        .filter((m): m is MediaFile => !!m)
        .map((m) => ({ id: m.id, mime: m.mime, data: m.data.toString("base64") })),
    };
  }

  /**
   * mode "all" substitui tudo; "settings" importa só configurações/produtos/logo;
   * "merge" importa as configurações e ACRESCENTA as comandas que ainda não existem
   * (usado para trazer os dados da versão antiga sem apagar o que já foi feito aqui).
   * Devolve quantas comandas foram gravadas.
   */
  importAll(b: BackupFile, mode: "all" | "settings" | "merge"): number {
    const valid = b.orders.filter(
      (o) =>
        o &&
        typeof o.id === "string" &&
        Number.isFinite(o.number) &&
        Array.isArray(o.items) &&
        !Number.isNaN(new Date(o.createdAt).getTime()),
    );
    let written = 0;
    this.transaction(() => {
      this.setMeta("settings", JSON.stringify({ ...b.settings, setupDone: true }));
      for (const m of b.media ?? []) {
        try {
          if (typeof m?.data === "string") this.putMedia(Buffer.from(m.data, "base64"));
        } catch {
          /* imagem estragada no backup: ignora */
        }
      }
      if (b.logo) {
        this.setMeta("logo", b.logo);
        this.setMeta("logoVersion", String(Date.now()));
        if (b.logoRaster) this.setMeta("logoRaster", JSON.stringify(b.logoRaster));
        else this.deleteMeta("logoRaster");
      } else if (mode !== "merge") {
        // em "merge" sem logo, mantém o logo atual
        this.deleteMeta("logo");
        this.deleteMeta("logoRaster");
        this.setMeta("logoVersion", "0");
      }
      if (mode === "all") {
        this.db.exec("DELETE FROM orders");
        for (const o of valid) {
          this.writeOrder({ ...o, updatedAt: o.updatedAt ?? o.createdAt }, true);
          written++;
        }
        this.setMeta("orderCounter", String(Math.max(1, Number(b.orderCounter) || 1)));
      } else if (mode === "merge") {
        let maxNumber = 0;
        for (const o of valid) {
          maxNumber = Math.max(maxNumber, o.number);
          if (this.getOrder(o.id)) continue;
          this.writeOrder({ ...o, updatedAt: o.updatedAt ?? o.createdAt }, true);
          written++;
        }
        const current = Number(this.getMeta("orderCounter") ?? 1);
        const next = Math.max(current, Number(b.orderCounter) || 1, maxNumber + 1);
        this.setMeta("orderCounter", String(next));
      }
    });
    return written;
  }

  /** Cópia consistente do banco (VACUUM INTO) — usada no backup automático. */
  snapshotTo(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file)) fs.rmSync(file);
    this.db.prepare("VACUUM INTO ?").run(file);
  }

  // ------------------------------------------------------------ sessions
  addSession(token: string, deviceName: string) {
    this.stmt("INSERT INTO sessions(token, device_name, created_at) VALUES(?, ?, ?)").run(
      token,
      deviceName,
      new Date().toISOString(),
    );
  }
  hasSession(token: string): boolean {
    return !!this.stmt("SELECT 1 FROM sessions WHERE token = ?").get(token);
  }
  clearSessions() {
    this.db.exec("DELETE FROM sessions");
  }

  close() {
    this.db.close();
  }
}
