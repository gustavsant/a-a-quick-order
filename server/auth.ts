/**
 * PIN de acesso opcional. Com PIN ativo, celulares precisam digitá-lo uma vez
 * (fica salvo num cookie). O próprio computador-servidor nunca precisa de PIN.
 */
import crypto from "node:crypto";
import os from "node:os";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Store } from "./db";

const COOKIE = "qo_session";

export function clientIp(req: IncomingMessage): string {
  return (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
}

function localAddresses(): Set<string> {
  const set = new Set(["127.0.0.1", "::1"]);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) set.add(a.address.replace(/^::ffff:/, ""));
  }
  return set;
}

/** A requisição veio do próprio computador onde o servidor roda? */
export function isServerMachine(req: IncomingMessage): boolean {
  return localAddresses().has(clientIp(req));
}

function readCookie(req: IncomingMessage, name: string): string | undefined {
  const header = req.headers.cookie ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pin, salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

function verifyPin(pin: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(pin, Buffer.from(saltHex, "hex"), 32);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, "hex"));
}

export class Auth {
  private attempts = new Map<string, { count: number; until: number }>();

  constructor(private store: Store) {}

  get required(): boolean {
    return !!this.store.getMeta("pinHash");
  }

  isAuthorized(req: IncomingMessage): boolean {
    if (!this.required) return true;
    if (isServerMachine(req)) return true;
    const token = readCookie(req, COOKIE);
    return !!token && this.store.hasSession(token);
  }

  /** Tenta entrar com o PIN. Bloqueia por 1 min após 5 erros seguidos. */
  login(req: IncomingMessage, res: ServerResponse, pin: string, deviceName: string): string | null {
    const ip = clientIp(req);
    const a = this.attempts.get(ip);
    if (a && a.count >= 5 && a.until > Date.now()) {
      return "Muitas tentativas. Aguarde um minuto.";
    }
    const stored = this.store.getMeta("pinHash");
    if (!stored || verifyPin(pin, stored)) {
      this.attempts.delete(ip);
      const token = crypto.randomBytes(24).toString("hex");
      this.store.addSession(token, deviceName);
      res.setHeader(
        "Set-Cookie",
        `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365 * 5}`,
      );
      return null;
    }
    const count = (a && a.until > Date.now() ? a.count : 0) + 1;
    this.attempts.set(ip, { count, until: Date.now() + 60_000 });
    return "PIN incorreto";
  }

  /** Define (ou remove, com null) o PIN. Desconecta todos os celulares. */
  setPin(pin: string | null) {
    if (pin) this.store.setMeta("pinHash", hashPin(pin));
    else this.store.deleteMeta("pinHash");
    this.store.clearSessions();
  }
}
