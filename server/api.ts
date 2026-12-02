import type { IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import { z } from "zod";
import type { ServerInfo, Settings } from "../src/lib/types";
import { localDateKey } from "../src/lib/format";
import { Auth, clientIp, isServerMachine } from "./auth";
import { ConflictError, Store, type BackupFile } from "./db";
import { EventHub } from "./events";
import { PrintQueue } from "./printer/queue";
import { listSystemPrinters } from "./printer/transports";

export const VERSION = "2.0.0";

export interface AppContext {
  store: Store;
  hub: EventHub;
  auth: Auth;
  printer: PrintQueue;
  port: () => number;
  close: () => void;
}

export function createContext(dataDir: string, port: () => number): AppContext {
  const store = new Store(dataDir);
  const hub = new EventHub(() => store.instanceId);
  const auth = new Auth(store);
  const printer = new PrintQueue(store, hub);
  return {
    store,
    hub,
    auth,
    printer,
    port,
    close: () => {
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
const itemSchema = z.object({
  id: z.string().max(64).optional().default(""),
  productId: z.string().max(64).optional(),
  name: z.string().max(200),
  qty: z.number().int().min(0).max(10_000),
  unitPrice: money,
  notes: z.string().max(500).optional(),
});
const payment = z.enum(["pix", "card", "cash"]);
const status = z.enum(["pending", "paid", "cancelled"]);

const newOrderSchema = z.object({
  id: z.string().max(64).optional(),
  customerName: z.string().max(200).optional(),
  whatsappText: z.string().max(20_000).optional(),
  items: z.array(itemSchema).min(1, "adicione ao menos um item").max(500),
  notes: z.string().max(2000).optional(),
  paymentMethod: payment.optional(),
  paid: z.boolean().optional(),
  print: z.boolean().optional(),
});

const orderPatchSchema = z.object({
  customerName: z.string().max(200).nullable().optional(),
  whatsappText: z.string().max(20_000).nullable().optional(),
  items: z.array(itemSchema).min(1).max(500).optional(),
  notes: z.string().max(2000).nullable().optional(),
  status: status.optional(),
  paymentMethod: payment.nullable().optional(),
  expectedUpdatedAt: z.string().optional(),
  print: z.boolean().optional(),
});

const printerSchema = z.object({
  type: z.enum(["none", "network", "system", "device"]),
  host: z.string().max(255),
  port: z.number().int().min(1).max(65535),
  name: z.string().max(255),
  path: z.string().max(255),
  paperWidth: z.union([z.literal(58), z.literal(80)]),
  encoding: z.enum(["cp850", "cp860", "ascii"]),
  autoPrint: z.boolean(),
  copies: z.number().int().min(1).max(5),
  printLogo: z.boolean(),
  printWhatsappText: z.boolean(),
  cut: z.boolean(),
});

const settingsPatchSchema = z.object({
  storeName: z.string().trim().min(1).max(80).optional(),
  footerText: z.string().max(300).optional(),
  themeHue: z.number().min(0).max(360).optional(),
  products: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().max(120),
        price: money,
        custom: z.boolean().optional(),
        category: z.string().max(60).optional(),
      }),
    )
    .max(300)
    .optional(),
  printer: printerSchema.partial().optional(),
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

export function lanUrls(port: number): string[] {
  const urls: string[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== "IPv4" || a.internal) continue;
      // ignora adaptadores virtuais comuns (Docker, VirtualBox, WSL...)
      if (/docker|veth|vbox|virtualbox|vmware|vEthernet|wsl|br-/i.test(name)) continue;
      urls.push(`http://${a.address}:${port}`);
    }
  }
  return urls;
}

function serverInfo(ctx: AppContext): ServerInfo {
  return {
    version: VERSION,
    port: ctx.port(),
    urls: lanUrls(ctx.port()),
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
    background_color: "#ffffff",
    theme_color: `oklch(0.42 0.18 ${settings.themeHue})`,
    icons,
  };
}

// ---------------------------------------------------------------- rotas
export function createApiHandler(ctx: AppContext) {
  const { store, hub, auth, printer } = ctx;

  const broadcastOrders = (...ids: string[]) => hub.broadcast({ type: "orders", ids });

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const p = url.pathname;
    const method = req.method ?? "GET";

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
          const body = parse(newOrderSchema, await readBody(req));
          const { print, ...input } = body;
          const existed = !!(input.id && store.getOrder(input.id));
          const order = store.createOrder(input, dev.name);
          if (!existed) {
            hub.broadcast({
              type: "orders",
              ids: [order.id],
              created: {
                number: order.number,
                deviceId: dev.id,
                deviceName: dev.name,
                total: order.total,
              },
            });
          }
          const wantPrint = !existed && (print || store.getSettings().printer.autoPrint);
          const printed = wantPrint && printer.isConfigured();
          if (printed) void printer.printOrder(order, dev.id);
          send(res, 201, { order, printQueued: printed });
          return true;
        }
      }

      const m = p.match(/^\/api\/orders\/([\w-]{1,64})(\/print)?$/);
      if (m) {
        const id = m[1];
        if (m[2]) {
          if (method !== "POST") throw new HttpError(405, "Método não suportado");
          const order = store.getOrder(id);
          if (!order) throw new HttpError(404, "Comanda não encontrada");
          if (!printer.isConfigured()) throw new HttpError(409, "Nenhuma impressora configurada");
          const job = await printer.printOrder(order, dev.id);
          send(res, job.status === "done" ? 200 : 502, job);
          return true;
        }
        if (method === "GET") {
          const order = store.getOrder(id);
          if (!order) throw new HttpError(404, "Comanda não encontrada");
          send(res, 200, order);
          return true;
        }
        if (method === "PATCH") {
          const { expectedUpdatedAt, print, ...patch } = parse(
            orderPatchSchema,
            await readBody(req),
          );
          let order;
          try {
            order = store.updateOrder(id, patch, expectedUpdatedAt);
          } catch (e) {
            if (e instanceof ConflictError) {
              send(res, 409, { error: e.message, current: e.current });
              return true;
            }
            throw e;
          }
          if (!order) throw new HttpError(404, "Comanda não encontrada");
          broadcastOrders(order.id);
          const printed = !!print && printer.isConfigured();
          if (printed) void printer.printOrder(order, dev.id);
          send(res, 200, { order, printQueued: printed });
          return true;
        }
        if (method === "DELETE") {
          if (!store.deleteOrder(id)) throw new HttpError(404, "Comanda não encontrada");
          broadcastOrders(id);
          send(res, 200, { ok: true });
          return true;
        }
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
      else {
        console.error(e);
        send(res, 500, { error: e instanceof Error ? e.message : "Erro interno" });
      }
      return true;
    }
  };
}
