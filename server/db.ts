/**
 * Banco de dados local da instância — um arquivo SQLite dentro da pasta de
 * dados (padrão: ./data/quick-order.db). Usa o SQLite embutido no Node
 * (node:sqlite), então não há nada nativo para compilar/instalar.
 */
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync, StatementSync } from "node:sqlite";
import {
  DEFAULT_PRINTER,
  DEFAULT_PRODUCTS,
  type LogoRaster,
  type Order,
  type OrderItem,
  type OrdersPage,
  type OrderStatus,
  type PaymentMethod,
  type Settings,
  type SettingsPatch,
  type Stats,
  PAYMENT_LABELS,
} from "../src/lib/types";
import { localDateKey, normalizeText, round2, uid } from "../src/lib/format";

type StoredSettings = Omit<Settings, "nextOrderNumber" | "logoVersion" | "pinEnabled">;

const DEFAULT_SETTINGS: StoredSettings = {
  storeName: "Meu Restaurante",
  footerText: "Obrigado pela preferência!",
  themeHue: 20,
  products: DEFAULT_PRODUCTS,
  printer: DEFAULT_PRINTER,
  setupDone: false,
};

export interface OrderFilter {
  status?: OrderStatus | "all";
  q?: string;
  from?: string; // YYYY-MM-DD (data local do servidor)
  to?: string;
  limit?: number;
  offset?: number;
}

export interface NewOrderInput {
  id?: string;
  customerName?: string;
  whatsappText?: string;
  items: OrderItem[];
  notes?: string;
  paymentMethod?: PaymentMethod;
  paid?: boolean;
}

export interface OrderPatch {
  customerName?: string | null;
  whatsappText?: string | null;
  items?: OrderItem[];
  notes?: string | null;
  status?: OrderStatus;
  paymentMethod?: PaymentMethod | null;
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
}

export class ConflictError extends Error {
  constructor(public current: Order) {
    super("A comanda foi alterada em outro dispositivo");
  }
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

  constructor(dataDir: string) {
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
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_ts);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_ts);
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        device_name TEXT,
        created_at TEXT NOT NULL
      );
    `);
    if (!this.getMeta("instanceId")) this.setMeta("instanceId", uid());
    if (!this.getMeta("orderCounter")) this.setMeta("orderCounter", "1");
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
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      printer: { ...DEFAULT_PRINTER, ...(saved.printer ?? {}) },
      products: saved.products ?? DEFAULT_SETTINGS.products,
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
      const { nextOrderNumber, printer, ...rest } = patch;
      const next: StoredSettings = {
        ...cur,
        ...rest,
        printer: { ...cur.printer, ...(printer ?? {}) },
      };
      this.setMeta("settings", JSON.stringify(next));
      if (nextOrderNumber !== undefined) {
        this.setMeta("orderCounter", String(Math.max(1, Math.floor(nextOrderNumber))));
      }
    });
    return this.getSettings();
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
      [o.customerName ?? "", String(o.number), ...o.items.map((i) => i.name)].join(" "),
    );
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
    ] as const;
    if (insert) {
      this.stmt(
        `INSERT INTO orders(number, status, customer_name, search, total, payment_method, created_ts, updated_at, data, id)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(...params, o.id);
    } else {
      this.stmt(
        `UPDATE orders SET number = ?, status = ?, customer_name = ?, search = ?, total = ?,
           payment_method = ?, created_ts = ?, updated_at = ?, data = ? WHERE id = ?`,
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

  private normalizeItems(items: OrderItem[]): OrderItem[] {
    return items
      .filter((it) => it.qty > 0 && it.name.trim())
      .map((it) => ({
        id: it.id || uid(),
        productId: it.productId || undefined,
        name: it.name.trim(),
        qty: Math.floor(it.qty),
        unitPrice: round2(Math.max(0, it.unitPrice)),
        notes: it.notes?.trim() || undefined,
      }));
  }

  createOrder(input: NewOrderInput, createdBy?: string): Order {
    return this.transaction(() => {
      if (input.id) {
        const existing = this.getOrder(input.id);
        if (existing) return existing; // reenvio do mesmo pedido (idempotente)
      }
      const number = Number(this.getMeta("orderCounter") ?? 1);
      this.setMeta("orderCounter", String(number + 1));
      const items = this.normalizeItems(input.items);
      const now = new Date().toISOString();
      const order: Order = {
        id: input.id || uid(),
        number,
        customerName: input.customerName?.trim() || undefined,
        whatsappText: input.whatsappText?.trim() || undefined,
        items,
        notes: input.notes?.trim() || undefined,
        total: round2(items.reduce((s, it) => s + it.qty * it.unitPrice, 0)),
        status: input.paid ? "paid" : "pending",
        paymentMethod: input.paymentMethod,
        createdAt: now,
        updatedAt: now,
        paidAt: input.paid ? now : undefined,
        createdBy: createdBy || undefined,
      };
      this.writeOrder(order, true);
      return order;
    });
  }

  updateOrder(id: string, patch: OrderPatch, expectedUpdatedAt?: string): Order | undefined {
    return this.transaction(() => {
      const cur = this.getOrder(id);
      if (!cur) return undefined;
      if (expectedUpdatedAt && cur.updatedAt !== expectedUpdatedAt) throw new ConflictError(cur);
      const next: Order = { ...cur, updatedAt: new Date().toISOString() };
      if (patch.customerName !== undefined)
        next.customerName = patch.customerName?.trim() || undefined;
      if (patch.whatsappText !== undefined)
        next.whatsappText = patch.whatsappText?.trim() || undefined;
      if (patch.notes !== undefined) next.notes = patch.notes?.trim() || undefined;
      if (patch.paymentMethod !== undefined) next.paymentMethod = patch.paymentMethod ?? undefined;
      if (patch.items) {
        next.items = this.normalizeItems(patch.items);
        next.total = round2(next.items.reduce((s, it) => s + it.qty * it.unitPrice, 0));
      }
      if (patch.status && patch.status !== cur.status) {
        next.status = patch.status;
        next.paidAt = patch.status === "paid" ? next.updatedAt : undefined;
      }
      this.writeOrder(next, false);
      return next;
    });
  }

  deleteOrder(id: string): boolean {
    return Number(this.stmt("DELETE FROM orders WHERE id = ?").run(id).changes) > 0;
  }

  // --------------------------------------------------------------- stats
  stats(from: string, to: string): Stats {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const sumSince = (ts: number) =>
      round2(
        (
          this.stmt(
            "SELECT COALESCE(SUM(total), 0) AS s FROM orders WHERE status = 'paid' AND created_ts >= ?",
          ).get(ts) as { s: number }
        ).s,
      );

    const fromTs = dayStart(from);
    const toTs = dayStart(to) + 86_400_000;
    const range = "status = 'paid' AND created_ts >= ? AND created_ts < ?";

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
         WHERE o.status = 'paid' AND o.created_ts >= ? AND o.created_ts < ?
         GROUP BY name ORDER BY qty DESC LIMIT 8`,
      ).all(fromTs, toTs) as { name: string; qty: number }[]
    ).map((r) => ({ name: r.name, value: r.qty }));

    const rows = this.stmt(`SELECT created_ts AS ts, total FROM orders WHERE ${range}`).all(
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
