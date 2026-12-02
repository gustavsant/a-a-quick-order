/**
 * Durante o desenvolvimento (npm run dev) a API roda dentro do próprio
 * servidor do Vite, então sincronização e impressão funcionam igual à produção.
 */
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Plugin } from "vite";
import { createApiHandler, createContext } from "./api";

export function quickOrderApi(): Plugin {
  return {
    name: "quick-order-api",
    configureServer(server) {
      let port = server.config.server.port ?? 5173;
      server.httpServer?.once("listening", () => {
        port = (server.httpServer?.address() as AddressInfo | null)?.port ?? port;
      });
      const ctx = createContext(path.resolve(process.env.DATA_DIR ?? "data"), () => port);
      const handle = createApiHandler(ctx);
      server.httpServer?.once("close", () => ctx.close());
      server.middlewares.use((req, res, next) => {
        handle(req, res).then((handled) => !handled && next(), next);
      });
    },
  };
}
