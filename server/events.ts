/**
 * Sincronização em tempo real: cada navegador (PC ou celular) mantém uma
 * conexão Server-Sent Events aberta em /api/events. Quando algo muda no
 * banco, o servidor avisa todos os dispositivos, que recarregam só o que
 * mudou. O EventSource do navegador reconecta sozinho se a rede cair.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DeviceInfo, ServerEvent } from "../src/lib/types";
import { uid } from "../src/lib/format";

interface Client extends DeviceInfo {
  connId: string;
  res: ServerResponse;
}

export class EventHub {
  private clients = new Set<Client>();
  private timer: NodeJS.Timeout;

  constructor(private instanceId: () => string) {
    // comentário a cada 20s mantém a conexão viva (Wi-Fi/celular derrubam conexões ociosas)
    this.timer = setInterval(() => {
      for (const c of this.clients) c.res.write(": ping\n\n");
    }, 20_000);
    this.timer.unref?.();
  }

  connect(
    req: IncomingMessage,
    res: ServerResponse,
    info: { deviceId: string; name: string; ip: string; isServer: boolean },
  ) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write("retry: 2000\n\n");
    const client: Client = {
      connId: uid(),
      id: info.deviceId,
      name: info.name,
      ip: info.ip,
      isServer: info.isServer,
      connectedAt: new Date().toISOString(),
      res,
    };
    this.clients.add(client);
    this.send(client, { type: "hello", instanceId: this.instanceId(), devices: this.devices() });
    this.broadcast({ type: "devices", devices: this.devices() });

    const cleanup = () => {
      if (!this.clients.delete(client)) return;
      this.broadcast({ type: "devices", devices: this.devices() });
    };
    req.on("close", cleanup);
    res.on("close", cleanup);
    res.on("error", cleanup);
  }

  private send(c: Client, ev: ServerEvent) {
    try {
      c.res.write(`data: ${JSON.stringify(ev)}\n\n`);
    } catch {
      /* conexão já fechada */
    }
  }

  broadcast(ev: ServerEvent) {
    for (const c of this.clients) this.send(c, ev);
  }

  /** Dispositivos conectados (um por aparelho, mesmo com várias abas abertas). */
  devices(): DeviceInfo[] {
    const byId = new Map<string, DeviceInfo>();
    for (const c of this.clients) {
      const prev = byId.get(c.id);
      if (!prev || prev.connectedAt > c.connectedAt) {
        byId.set(c.id, {
          id: c.id,
          name: c.name,
          ip: c.ip,
          connectedAt: c.connectedAt,
          isServer: c.isServer,
        });
      }
    }
    return [...byId.values()].sort((a, b) =>
      a.isServer === b.isServer ? a.connectedAt.localeCompare(b.connectedAt) : a.isServer ? -1 : 1,
    );
  }

  /** Atualiza o nome exibido de um dispositivo já conectado. */
  rename(deviceId: string, name: string) {
    let changed = false;
    for (const c of this.clients) {
      if (c.id === deviceId && c.name !== name) {
        c.name = name;
        changed = true;
      }
    }
    if (changed) this.broadcast({ type: "devices", devices: this.devices() });
  }

  close() {
    clearInterval(this.timer);
    for (const c of this.clients) c.res.end();
    this.clients.clear();
  }
}
