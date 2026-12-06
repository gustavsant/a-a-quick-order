import type { IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import { z } from "zod";
import type { KitchenTicket, Order, ServerInfo, Settings } from "../src/lib/types";
import { localDateKey, MAX_WEIGHT_KG, monthKey } from "../src/lib/format";
import { Auth, clientIp, isServerMachine } from "./auth";
import {
  ClosedError,
  InvalidError,
  NotFoundError,
  Store,
  type BackupFile,
  type ChangeResult,
} from "./db";
import { EventHub } from "./events";
import { lanAddresses } from "./net";
import { Diagnostics } from "./diagnostics";
import type { MdnsResponder } from "./mdns";
import { PrintQueue } from "./printer/queue";
import { listSystemPrinters } from "./printer/transports";

export const VERSION = "2.6.0";

export interface AppContext {
  store: Store;
  hub: EventHub;
  auth: Auth;
  printer: PrintQueue;
  diag: Diagnostics;
  port: () => number;
  /** endereços extras definidos pelo servidor (index.ts) */
  net: {
    /** também atende na porta 80: endereço sem ":3000" */
    shortPort: boolean;
    mdns?: MdnsResponder;
  };
  close: () => void;
}

export function createContext(dataDir: string, port: () => number): AppContext {
  const store = new Store(dataDir, { version: VERSION });
  const hub = new EventHub(() => store.instanceId);
  const auth = new Auth(store);
  const printer = new PrintQueue(store, hub);
  const net: AppContext["net"] = { shortPort: false };
  const diag = new Diagnostics(
    () => (net.shortPort ? [port(), 80] : [port()]),
    () => {
      try {
        return JSON.parse(store.getMeta("lanIpChange") ?? "null") ?? undefined;
      } catch {
        return undefined;
      }
    },
  );

  // guarda o IP do computador para avisar quando ele mudar (os celulares perdem o endereço)
  const trackIp = () => {
    const ip = lanAddresses(os.networkInterfaces()).find((a) => a.kind !== "vpn")?.address;
    if (!ip) return;
    const last = store.getMeta("lanIp");
    if (last === ip) return;
    if (last)
      store.setMeta(
        "lanIpChange",
        JSON.stringify({ from: last, to: ip, at: new Date().toISOString() }),
      );
    store.setMeta("lanIp", ip);
  };
  trackIp();
  const ipTimer = setInterval(trackIp, 60_000);
  ipTimer.unref?.();

  return {
    store,
    hub,
    auth,
    printer,
    diag,
    port,
    net,
    close: () => {
      clearInterval(ipTimer);
      net.mdns?.stop();
      hub.close();
      store.close();
    },
  };
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// ------------------------------------------------------------ validação
const money = z.number().finite().min(0).max(1_000_000);
/** peso de um item de self service, em kg (até 50 kg) */
const weight = z.number().finite().gt(0).max(MAX_WEIGHT_KG);
const itemSchema = z.object({
  id: z.string().max(64).optional(),
  productId: z.string().max(64).optional(),
  name: z.string().max(200),
  qty: z.number().int().min(1).max(10_000),
  unitPrice: money,
  notes: z.string().max(500).optional(),
  kitchen: z.boolean().optional(),
  weightKg: weight.optional(),
  pricePerKg: money.optional(),
});
const payment = z.enum(["pix", "card", "cash"]);
const rate = z.number().finite().min(0).max(100);

const newOrderSchema = z.object({
  id: z.string().max(64).optional(),
  customerName: z.string().max(200).optional(),
  items: z.array(itemSchema).max(500),
  notes: z.string().max(2000).optional(),
});

const addItemsSchema = z.object({ items: z.array(itemSchema).min(1).max(500) });

const itemPatchSchema = z.object({
  qty: z.number().int().min(0).max(10_000).optional(),
  notes: z.string().max(500).nullable().optional(),
  unitPrice: money.optional(),
  weightKg: weight.optional(),
});

const orderPatchSchema = z.object({
  customerName: z.string().max(200).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

const closeSchema = z.object({ paymentMethod: payment, serviceRate: rate });

const printSchema = z.object({
  kind: z.enum(["conferencia", "pedido"]),
  ticket: z.number().int().min(1).optional(),
  /** só para a conferência: taxa escolhida ao fechar (ex.: hóspede recusou os 10%) */
  serviceRate: rate.optional(),
  /** só para a conferência: idioma */
  lang: z.enum(["pt", "en"]).optional(),
});

const printerSchema = z.object({
  type: z.enum(["none", "network", "system", "device"]),
  host: z.string().max(255),
  port: z.number().int().min(1).max(65535),
  name: z.string().max(255),
  path: z.string().max(255),
  paperWidth: z.union([z.literal(58), z.literal(80)]),
  encoding: z.enum(["cp850", "cp860", "ascii"]),
  kitchenAuto: z.boolean(),
  copies: z.number().int().min(1).max(5),
  printLogo: z.boolean(),
  cut: z.boolean(),
});

const settingsPatchSchema = z.object({
  storeName: z.string().trim().min(1).max(80).optional(),
  footerText: z.string().max(300).optional(),
  footerTextEn: z.string().max(300).optional(),
  themeHue: z.number().min(0).max(360).optional(),
  products: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().max(120),
        price: money,
        custom: z.boolean().optional(),
        category: z.string().max(60).optional(),
        kitchen: z.boolean().optional(),
        nameEn: z.string().max(120).optional(),
        byWeight: z.boolean().optional(),
      }),
    )
    .max(300)
    .optional(),
  printer: printerSchema.partial().optional(),
  serviceRate: rate.optional(),
  setupDone: z.boolean().optional(),
  nextOrderNumber: z.number().int().min(1).max(1_000_000_000).optional(),
});

const logoSchema = z.object({
  dataUrl: z
    .string()
    .max(2_000_000)
    .regex(/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/),
  raster: z
    .object({
      width: z.number().int().min(8).max(576).multipleOf(8),
      height: z.number().int().min(1).max(400),
      data: z.string().max(100_000),
    })
    .nullable(),
});

// ------------------------------------------------------------- helpers
function send(res: ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(json);
}

async function readBody(req: IncomingMessage, limit = 3_000_000): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, "Arquivo grande demais");
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "JSON inválido");
  }
}

function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new HttpError(400, `Dados inválidos: ${first.path.join(".")} ${first.message}`);
  }
  return r.data;
}

function device(req: IncomingMessage, url: URL) {
  const decode = (s: string | null | undefined) => {
    try {
      return s ? decodeURIComponent(s) : "";
    } catch {
      return s ?? "";
    }
  };
  const id =
    (req.headers["x-device-id"] as string | undefined) || url.searchParams.get("deviceId") || "";
  const name =
    decode(req.headers["x-device-name"] as string | undefined) ||
    decode(url.searchParams.get("deviceName")) ||
    "Dispositivo";
  return { id: id.slice(0, 64), name: name.slice(0, 60) };
}

/** Endereços para os celulares (o primeiro vira o QR code). Sem ":porta" quando atende na 80. */
export function lanUrls(port: number, short = false): string[] {
  return lanNetworks(port, short).map((n) => n.url);
}

function lanNetworks(port: number, short = false) {
  return lanAddresses(os.networkInterfaces()).map((a) => ({
    url: short || port === 80 ? `http://${a.address}` : `http://${a.address}:${port}`,
    name: a.name,
    kind: a.kind,
  }));
}

function mdnsUrl(ctx: AppContext) {
  const m = ctx.net.mdns;
  if (!m?.active) return undefined;
  return ctx.net.shortPort || ctx.port() === 80
    ? `http://${m.fqdn()}`
    : `http://${m.fqdn()}:${ctx.port()}`;
}

function serverInfo(ctx: AppContext): ServerInfo {
  return {
    version: VERSION,
    port: ctx.port(),
    urls: lanUrls(ctx.port(), ctx.net.shortPort),
    networks: lanNetworks(ctx.port(), ctx.net.shortPort),
    mdnsUrl: mdnsUrl(ctx),
    hostname: os.hostname(),
    dataDir: ctx.store.dataDir,
    platform: process.platform,
  };
}

function manifest(settings: Settings) {
  const icons = settings.logoVersion
    ? [{ src: `/api/logo?v=${settings.logoVersion}`, sizes: "any", purpose: "any" }]
    : [{ src: "/favicon.ico", sizes: "48x48", type: "image/x-icon" }];
  return {
    name: settings.storeName,
    short_name: settings.storeName.slice(0, 12),
    start_url: "/",
    display: "standalone",
    background_color: "#f8f5ef",
    theme_color: `oklch(0.2 0.014 ${settings.themeHue})`,
    icons,
  };
}

// ---------------------------------------------------------------- rotas
export function createApiHandler(ctx: AppContext) {
  const { store, hub, auth, printer } = ctx;

  const broadcastOrders = (...ids: string[]) => hub.broadcast({ type: "orders", ids });

  /**
   * Depois de abrir/lançar/alterar: avisa os aparelhos e, se a alteração gerou
   * um pedido para a cozinha, manda imprimir. Devolve o que o aparelho precisa saber.
   */
  const afterChange = (r: ChangeResult, dev: { id: string; name: string }, notify = true) => {
    if (r.changed && notify) broadcastOrders(r.order.id);
    let printQueued = false;
    if (r.changed && r.ticket && printer.kitchenAuto()) {
      void printer.printKitchen(r.order, r.ticket, dev.id);
      printQueued = true;
    }
    return { order: r.order, ticket: r.changed ? r.ticket : undefined, printQueued };
  };

  const ticketOf = (o: Order, n?: number): KitchenTicket => {
    const t = n ? o.tickets?.find((x) => x.n === n) : o.tickets?.at(-1);
    if (!t) throw new HttpError(404, "Pedido não encontrado nesta comanda");
    return t;
  };

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const p = url.pathname;
    const method = req.method ?? "GET";

    // registro de acessos dos celulares (diagnóstico de conexão)
    const fromServer = isServerMachine(req);
    if (!fromServer) ctx.diag.access.record(req, clientIp(req));

    if (p === "/manifest.webmanifest") {
      res.writeHead(200, { "Content-Type": "application/manifest+json; charset=utf-8" });
      res.end(JSON.stringify(manifest(store.getSettings())));
      return true;
    }
    if (!p.startsWith("/api/")) return false;

    try {
      const dev = device(req, url);

      // ---- rotas públicas
      if (p === "/api/bootstrap" && method === "GET") {
        const authorized = auth.isAuthorized(req);
        if (!authorized) ctx.diag.access.markPin(clientIp(req));
        send(res, 200, {
          instanceId: store.instanceId,
          authRequired: auth.required,
          authorized,
          isServer: isServerMachine(req),
          storeName: store.getSettings().storeName,
          logoVersion: store.getSettings().logoVersion,
          themeHue: store.getSettings().themeHue,
        });
        return true;
      }
      // erro do navegador antes do sistema abrir (ex: navegador antigo) — vem do index.html
      if (p === "/api/client-log" && method === "POST") {
        const body = (await readBody(req, 4000).catch(() => ({}))) as { m?: unknown };
        if (!fromServer && typeof body.m === "string")
          ctx.diag.access.clientError(
            clientIp(req),
            body.m,
            String(req.headers["user-agent"] ?? ""),
          );
        res.writeHead(204).end();
        return true;
      }
      if (p === "/api/auth" && method === "POST") {
        const body = parse(z.object({ pin: z.string().max(32) }), await readBody(req));
        const err = auth.login(req, res, body.pin, dev.name);
        if (err) throw new HttpError(401, err);
        send(res, 200, { ok: true });
        return true;
      }
      if (p === "/api/logo" && method === "GET") {
        const logo = store.getLogo();
        if (!logo) throw new HttpError(404, "Sem logo");
        res.writeHead(200, {
          "Content-Type": logo.mime,
          "Cache-Control": url.searchParams.has("v")
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        });
        res.end(logo.data);
        return true;
      }

      // ---- daqui pra baixo precisa estar autorizado
      if (!auth.isAuthorized(req)) throw new HttpError(401, "PIN necessário");

      if (p === "/api/events" && method === "GET") {
        hub.connect(req, res, {
          deviceId: dev.id || `anon-${clientIp(req)}`,
          name: dev.name,
          ip: clientIp(req),
          isServer: isServerMachine(req),
        });
        return true;
      }

      if (p === "/api/settings") {
        if (method === "GET") return (send(res, 200, store.getSettings()), true);
        if (method === "PUT") {
          const patch = parse(settingsPatchSchema, await readBody(req));
          const s = store.updateSettings(patch);
          hub.broadcast({ type: "settings" });
          send(res, 200, s);
          return true;
        }
      }

      if (p === "/api/pin" && method === "PUT") {
        if (!isServerMachine(req))
          throw new HttpError(403, "O PIN só pode ser alterado no computador-servidor");
        const body = parse(
          z.object({
            pin: z
              .string()
              .regex(/^\d{4,8}$/, "use de 4 a 8 números")
              .nullable(),
          }),
          await readBody(req),
        );
        auth.setPin(body.pin);
        hub.broadcast({ type: "settings" });
        send(res, 200, { ok: true });
        return true;
      }

      if (p === "/api/logo") {
        if (method === "PUT") {
          const body = parse(logoSchema, await readBody(req));
          store.setLogo(body.dataUrl, body.raster);
        } else if (method === "DELETE") {
          store.setLogo(null, null);
        } else throw new HttpError(405, "Método não suportado");
        hub.broadcast({ type: "settings" });
        send(res, 200, store.getSettings());
        return true;
      }

      if (p === "/api/orders") {
        if (method === "GET") {
          const sp = url.searchParams;
          const st = sp.get("status");
          send(
            res,
            200,
            store.listOrders({
              status: st === "pending" || st === "paid" || st === "cancelled" ? st : "all",
              q: sp.get("q") ?? undefined,
              from: sp.get("from") || undefined,
              to: sp.get("to") || undefined,
              limit: Number(sp.get("limit") ?? 100),
              offset: Number(sp.get("offset") ?? 0),
            }),
          );
          return true;
        }
        if (method === "POST") {
          const input = parse(newOrderSchema, await readBody(req));
          const r = store.createOrder(input, dev.name);
          if (r.changed) {
            hub.broadcast({
              type: "orders",
              ids: [r.order.id],
              created: {
                number: r.order.number,
                deviceId: dev.id,
                deviceName: dev.name,
                customerName: r.order.customerName,
              },
            });
          }
          send(res, 201, afterChange(r, dev, false));
          return true;
        }
      }

      const m = p.match(
        /^\/api\/orders\/([\w-]{1,64})(?:\/(items|close|cancel|reopen|print|merge)(?:\/([\w-]{1,64}))?)?$/,
      );
      if (m) {
        const [, id, action, itemId] = m;

        if (action === "items" && !itemId && method === "POST") {
          const body = parse(addItemsSchema, await readBody(req));
          const r = store.addItems(id, body.items, dev.name);
          if (r.changed) {
            hub.broadcast({
              type: "orders",
              ids: [id],
              launched: {
                number: r.order.number,
                deviceId: dev.id,
                deviceName: dev.name,
                customerName: r.order.customerName,
                count: body.items.reduce((n, it) => n + it.qty, 0),
              },
            });
          }
          send(res, 200, afterChange(r, dev, false));
          return true;
        }
        if (action === "items" && itemId && (method === "PATCH" || method === "DELETE")) {
          const patch =
            method === "DELETE" ? { qty: 0 } : parse(itemPatchSchema, await readBody(req));
          send(res, 200, afterChange(store.updateItem(id, itemId, patch, dev.name), dev));
          return true;
        }
        if (action === "close" && method === "POST") {
          const body = parse(closeSchema, await readBody(req));
          const order = store.closeOrder(id, body.paymentMethod, body.serviceRate);
          broadcastOrders(id);
          send(res, 200, { order });
          return true;
        }
        if ((action === "cancel" || action === "reopen") && method === "POST") {
          const order = store.setStatus(id, action === "cancel" ? "cancelled" : "pending");
          broadcastOrders(id);
          send(res, 200, { order });
          return true;
        }
        if (action === "merge" && method === "POST") {
          const body = parse(z.object({ into: z.string().min(1).max(64) }), await readBody(req));
          const r = store.mergeOrders(id, body.into, dev.name);
          hub.broadcast({
            type: "orders",
            ids: [r.source.id, r.target.id],
            merged: {
              from: r.source.number,
              to: r.target.number,
              deviceId: dev.id,
              deviceName: dev.name,
            },
          });
          send(res, 200, r);
          return true;
        }
        if (action === "print" && method === "POST") {
          const body = parse(printSchema, await readBody(req));
          const order = store.getOrder(id);
          if (!order) throw new HttpError(404, "Comanda não encontrada");
          if (!printer.isConfigured()) throw new HttpError(409, "Nenhuma impressora configurada");
          const job =
            body.kind === "pedido"
              ? await printer.printKitchen(order, ticketOf(order, body.ticket), dev.id)
              : await printer.printBill(order, dev.id, body.serviceRate, body.lang);
          send(res, job.status === "done" ? 200 : 502, job);
          return true;
        }
        if (action) throw new HttpError(405, "Método não suportado");

        if (method === "GET") {
          const order = store.getOrder(id);
          if (!order) throw new HttpError(404, "Comanda não encontrada");
          send(res, 200, order);
          return true;
        }
        if (method === "PATCH") {
          const patch = parse(orderPatchSchema, await readBody(req));
          const order = store.updateOrder(id, patch);
          broadcastOrders(id);
          send(res, 200, { order });
          return true;
        }
        if (method === "DELETE") {
          if (!store.deleteOrder(id)) throw new HttpError(404, "Comanda não encontrada");
          broadcastOrders(id);
          send(res, 200, { ok: true });
          return true;
        }
      }

      if (p === "/api/tips" && method === "GET") {
        // meses "YYYY-MM"; inválido ou vazio = mês atual
        const month = (v: string | null) =>
          v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : monthKey();
        let from = month(url.searchParams.get("from"));
        let to = month(url.searchParams.get("to"));
        if (from > to) [from, to] = [to, from];
        send(res, 200, store.tips(from, to));
        return true;
      }

      if (p === "/api/insights" && method === "GET") {
        const today = localDateKey();
        const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : today);
        let from = day(url.searchParams.get("from"));
        let to = day(url.searchParams.get("to"));
        if (from > to) [from, to] = [to, from];
        // no máximo ~3 anos de uma vez
        const minFrom = localDateKey(new Date(new Date(to).getTime() - 1100 * 86_400_000));
        if (from < minFrom) from = minFrom;
        send(res, 200, store.insights(from, to));
        return true;
      }

      if (p === "/api/stats" && method === "GET") {
        const today = localDateKey();
        const from = url.searchParams.get("from") || today;
        const to = url.searchParams.get("to") || today;
        send(res, 200, store.stats(from, to));
        return true;
      }

      if (p === "/api/devices" && method === "GET") return (send(res, 200, hub.devices()), true);
      if (p === "/api/devices/me" && method === "PUT") {
        const body = parse(
          z.object({ name: z.string().trim().min(1).max(60) }),
          await readBody(req),
        );
        hub.rename(dev.id, body.name);
        send(res, 200, { ok: true });
        return true;
      }

      if (p === "/api/server-info" && method === "GET")
        return (send(res, 200, serverInfo(ctx)), true);

      // ---- diagnóstico de conexão (só no computador-servidor)
      if (p.startsWith("/api/diagnostics")) {
        if (!fromServer)
          throw new HttpError(403, "O diagnóstico só abre no computador do restaurante");
        if (p === "/api/diagnostics" && method === "GET") {
          const report = await ctx.diag.report(url.searchParams.has("refresh"));
          const live = new Set(hub.devices().map((d) => d.ip));
          send(res, 200, {
            report,
            info: serverInfo(ctx),
            access: ctx.diag.access.list().map((e) => ({ ...e, live: live.has(e.ip) })),
          });
          return true;
        }
        if (p === "/api/diagnostics/phone" && method === "POST") {
          const body = parse(z.object({ ip: z.string().max(40) }), await readBody(req));
          send(res, 200, await ctx.diag.checkPhone(body.ip));
          return true;
        }
        if (p === "/api/diagnostics/firewall" && method === "POST") {
          send(res, 200, await ctx.diag.fixFirewall());
          return true;
        }
        throw new HttpError(404, "Não encontrado");
      }

      if (p === "/api/printers" && method === "GET") {
        send(res, 200, { printers: await listSystemPrinters(), platform: process.platform });
        return true;
      }
      if (p === "/api/printer/test" && method === "POST") {
        const body = parse(z.object({ printer: printerSchema }), await readBody(req));
        const job = await printer.printTest(body.printer, dev.id);
        send(res, job.status === "done" ? 200 : 502, job);
        return true;
      }

      if (p === "/api/backup") {
        if (method === "GET") {
          const name = `backup-${store
            .getSettings()
            .storeName.normalize("NFD")
            .replace(/[^\w]+/g, "-")
            .toLowerCase()}-${localDateKey()}.json`;
          res.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": `attachment; filename="${name}"`,
          });
          res.end(JSON.stringify(store.exportAll()));
          return true;
        }
        if (method === "POST") {
          const m = url.searchParams.get("mode");
          const mode = m === "settings" || m === "merge" ? m : "all";
          const body = (await readBody(req, 300_000_000)) as Partial<BackupFile>;
          if (body?.app !== "quick-order" || !body.settings || !Array.isArray(body.orders)) {
            throw new HttpError(400, "Arquivo de backup inválido");
          }
          parse(settingsPatchSchema, { ...body.settings, setupDone: true });
          const written = store.importAll(body as BackupFile, mode);
          hub.broadcast({ type: "reset" });
          send(res, 200, { ok: true, orders: written });
          return true;
        }
      }

      throw new HttpError(404, "Rota não encontrada");
    } catch (e) {
      if (res.headersSent) {
        res.end();
        return true;
      }
      if (e instanceof HttpError) send(res, e.status, { error: e.message });
      else if (e instanceof NotFoundError) send(res, 404, { error: e.message });
      else if (e instanceof InvalidError) send(res, 400, { error: e.message });
      else if (e instanceof ClosedError) send(res, 409, { error: e.message, current: e.current });
      else {
        console.error(e);
        send(res, 500, { error: e instanceof Error ? e.message : "Erro interno" });
      }
      return true;
    }
  };
}
