/**
 * Endereço fixo na rede: responde "pousada-vale-azul.local" com o IP atual
 * deste computador (mDNS/Bonjour, o mesmo que impressoras e Apple TV usam).
 * Assim um atalho salvo no iPhone continua funcionando mesmo se o roteador
 * trocar o IP do computador. Se a porta 5353 não puder ser usada, só desliga.
 */
import dgram from "node:dgram";
import os from "node:os";
import { lanAddresses, sameSubnet } from "./net";

const GROUP = "224.0.0.251";
const PORT = 5353;
const TYPE_A = 1;
const TYPE_ANY = 255;

/** "Pousada Vale Azul" -> "pousada-vale-azul" (vira pousada-vale-azul.local) */
export function mdnsName(storeName: string): string {
  const slug = storeName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "comandas";
}

/** Lê um nome do pacote DNS (com ponteiros de compressão). */
function readName(buf: Buffer, offset: number): { name: string; next: number } {
  const labels: string[] = [];
  let pos = offset;
  let next = -1;
  for (let jumps = 0; jumps < 20; jumps++) {
    if (pos >= buf.length) throw new Error("nome truncado");
    const len = buf[pos];
    if (len === 0) {
      if (next < 0) next = pos + 1;
      return { name: labels.join("."), next };
    }
    if ((len & 0xc0) === 0xc0) {
      if (next < 0) next = pos + 2;
      pos = ((len & 0x3f) << 8) | buf[pos + 1];
      continue;
    }
    labels.push(buf.toString("utf8", pos + 1, pos + 1 + len));
    pos += 1 + len;
  }
  throw new Error("nome em loop");
}

function writeName(name: string): Buffer {
  const parts = name.split(".").filter(Boolean);
  return Buffer.concat([
    ...parts.map((p) => {
      const b = Buffer.from(p, "utf8");
      return Buffer.concat([Buffer.from([b.length]), b]);
    }),
    Buffer.from([0]),
  ]);
}

export interface MdnsQuestion {
  name: string;
  type: number;
  /** pediu resposta direta (unicast) */
  unicast: boolean;
}

export function parseQuery(buf: Buffer): { id: number; questions: MdnsQuestion[] } | null {
  if (buf.length < 12) return null;
  const flags = buf.readUInt16BE(2);
  if (flags & 0x8000) return null; // é resposta, não pergunta
  const qd = buf.readUInt16BE(4);
  const questions: MdnsQuestion[] = [];
  let pos = 12;
  try {
    for (let i = 0; i < qd; i++) {
      const { name, next } = readName(buf, pos);
      const type = buf.readUInt16BE(next);
      const cls = buf.readUInt16BE(next + 2);
      questions.push({ name: name.toLowerCase(), type, unicast: !!(cls & 0x8000) });
      pos = next + 4;
    }
  } catch {
    return null;
  }
  return { id: buf.readUInt16BE(0), questions };
}

/** Resposta com o registro A (nome -> IPv4). `legacy`: pergunta comum de DNS (porta != 5353). */
export function buildAnswer(host: string, ip: string, opts: { legacy?: { id: number } } = {}) {
  const name = writeName(host);
  const header = Buffer.alloc(12);
  header.writeUInt16BE(opts.legacy?.id ?? 0, 0);
  header.writeUInt16BE(0x8400, 2); // resposta autoritativa
  header.writeUInt16BE(opts.legacy ? 1 : 0, 4);
  header.writeUInt16BE(1, 6);
  const question = opts.legacy
    ? Buffer.concat([name, Buffer.from([0, TYPE_A, 0, 1])])
    : Buffer.alloc(0);
  const rr = Buffer.alloc(10);
  rr.writeUInt16BE(TYPE_A, 0);
  rr.writeUInt16BE(opts.legacy ? 0x0001 : 0x8001, 2); // IN (+ "cache flush" no mDNS)
  rr.writeUInt32BE(opts.legacy ? 10 : 120, 4);
  rr.writeUInt16BE(4, 8);
  const addr = Buffer.from(ip.split(".").map(Number));
  return Buffer.concat([header, question, name, rr, addr]);
}

export class MdnsResponder {
  private socket?: dgram.Socket;
  private joined = new Set<string>();
  private timer?: NodeJS.Timeout;
  active = false;

  constructor(private host: () => string) {}

  /** nome completo: "pousada-vale-azul.local" */
  fqdn() {
    return `${this.host()}.local`;
  }

  /** Liga o responder. Resolve `false` se a porta 5353 não puder ser usada. */
  start(): Promise<boolean> {
    return new Promise((resolve) => {
      const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
      this.socket = sock;
      sock.on("error", () => {
        this.stop();
        resolve(false);
      });
      sock.on("message", (msg, rinfo) => this.onMessage(msg, rinfo));
      sock.bind(PORT, () => {
        try {
          sock.setMulticastTTL(255);
          sock.setMulticastLoopback(true);
        } catch {
          /* segue */
        }
        this.active = true;
        this.join();
        this.announce();
        // placas de rede mudam (Wi-Fi reconecta, cabo ligado): entra nos grupos de novo
        this.timer = setInterval(() => {
          this.join();
        }, 30_000);
        this.timer.unref?.();
        resolve(true);
      });
      sock.unref?.();
    });
  }

  private join() {
    if (!this.socket) return;
    for (const a of lanAddresses(os.networkInterfaces())) {
      if (a.kind === "vpn" || this.joined.has(a.address)) continue;
      try {
        this.socket.addMembership(GROUP, a.address);
        this.joined.add(a.address);
      } catch {
        /* placa sem multicast */
      }
    }
  }

  /** Avisa a rede do endereço atual (ajuda quem já tinha o nome guardado). */
  private announce() {
    for (const a of lanAddresses(os.networkInterfaces())) {
      if (a.kind === "vpn") continue;
      this.sendMulticast(buildAnswer(this.fqdn(), a.address), a.address);
    }
  }

  private sendMulticast(packet: Buffer, iface: string) {
    try {
      this.socket?.setMulticastInterface(iface);
      this.socket?.send(packet, PORT, GROUP);
    } catch {
      /* ignora */
    }
  }

  private onMessage(msg: Buffer, rinfo: dgram.RemoteInfo) {
    const q = parseQuery(msg);
    if (!q) return;
    const host = this.fqdn().toLowerCase();
    const wanted = q.questions.find(
      (x) => x.name === host && (x.type === TYPE_A || x.type === TYPE_ANY),
    );
    if (!wanted) return;
    const addrs = lanAddresses(os.networkInterfaces()).filter((a) => a.kind !== "vpn");
    const own = addrs.find((a) => sameSubnet(rinfo.address, a)) ?? addrs[0];
    if (!own) return;
    if (rinfo.port !== PORT) {
      // pergunta de DNS comum mandada para o mDNS: responde direto a quem perguntou
      this.socket?.send(
        buildAnswer(this.fqdn(), own.address, { legacy: { id: q.id } }),
        rinfo.port,
        rinfo.address,
      );
      return;
    }
    const packet = buildAnswer(this.fqdn(), own.address);
    if (wanted.unicast) this.socket?.send(packet, rinfo.port, rinfo.address);
    else this.sendMulticast(packet, own.address);
  }

  stop() {
    this.active = false;
    clearInterval(this.timer);
    try {
      this.socket?.close();
    } catch {
      /* já fechado */
    }
    this.socket = undefined;
    this.joined.clear();
  }
}
