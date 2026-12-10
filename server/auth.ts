/**
 * PIN de acesso opcional. Com PIN ativo, celulares precisam digitá-lo uma vez
 * (fica salvo num cookie). O próprio computador-servidor nunca precisa de PIN.
 *
 * Senha do administrador (opcional): protege o Dashboard e o backup em TODOS os
 * aparelhos, inclusive no computador-servidor (onde o caixa trabalha). Quem digita
 * a senha ganha um acesso curto, que vale só enquanto estiver usando.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Store } from "./db";

const COOKIE = "qo_session";
const ADMIN_COOKIE = "qo_admin";
/** chave no banco (tabela meta) com o hash da senha do administrador */
export const ADMIN_KEY = "adminHash";
/** sem nenhum pedido do Dashboard por 15 min, pede a senha de novo */
const ADMIN_IDLE_MS = 15 * 60_000;
/** e, mesmo em uso, no máximo 12 h com a mesma senha digitada */
const ADMIN_MAX_MS = 12 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export interface AuthError {
  status: number;
  error: string;
}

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
  private adminSessions = new Map<string, { created: number; seen: number }>();
  private adminFails = new Map<string, { fails: number; last: number; until: number }>();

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

  // ------------------------------------------------ senha do administrador

  /** Há senha do administrador? (protege o Dashboard e o backup) */
  get adminRequired(): boolean {
    return !!this.store.getMeta(ADMIN_KEY);
  }

  /**
   * Pode ver o Dashboard/backup? Sem senha definida, todos podem. Cada pedido
   * renova o prazo (15 min sem uso e a senha é pedida de novo).
   */
  isAdmin(req: IncomingMessage): boolean {
    if (!this.adminRequired) return true;
    const token = readCookie(req, ADMIN_COOKIE);
    const s = token ? this.adminSessions.get(token) : undefined;
    if (!token || !s) return false;
    const now = Date.now();
    if (now - s.seen > ADMIN_IDLE_MS || now - s.created > ADMIN_MAX_MS) {
      this.adminSessions.delete(token);
      return false;
    }
    s.seen = now;
    return true;
  }

  /** Confere a senha e libera o Dashboard neste aparelho (cookie que some ao fechar o navegador). */
  adminLogin(req: IncomingMessage, res: ServerResponse, password: string): AuthError | null {
    const ip = clientIp(req);
    const blocked = this.adminBlocked(ip);
    if (blocked) return blocked;
    const stored = this.store.getMeta(ADMIN_KEY);
    if (!stored) return null; // sem senha: nada a liberar
    if (!verifyPin(password.trim(), stored)) return this.adminFail(ip, "Senha incorreta");
    this.adminFails.delete(ip);
    const now = Date.now();
    for (const [t, s] of this.adminSessions) {
      if (now - s.seen > ADMIN_IDLE_MS || now - s.created > ADMIN_MAX_MS)
        this.adminSessions.delete(t);
    }
    const token = crypto.randomBytes(24).toString("hex");
    this.adminSessions.set(token, { created: now, seen: now });
    res.setHeader("Set-Cookie", `${ADMIN_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict`);
    return null;
  }

  /** Bloqueia o Dashboard de novo neste aparelho. */
  adminLogout(req: IncomingMessage, res: ServerResponse) {
    const token = readCookie(req, ADMIN_COOKIE);
    if (token) this.adminSessions.delete(token);
    res.setHeader("Set-Cookie", `${ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
  }

  /**
   * Cria, troca ou remove (null) a senha. Se já existe uma, precisa da atual.
   * Qualquer mudança bloqueia o Dashboard em todos os aparelhos.
   */
  setAdminPassword(
    req: IncomingMessage,
    current: string | undefined,
    next: string | null,
  ): AuthError | null {
    const ip = clientIp(req);
    const stored = this.store.getMeta(ADMIN_KEY);
    if (stored) {
      const blocked = this.adminBlocked(ip);
      if (blocked) return blocked;
      if (!current || !verifyPin(current.trim(), stored))
        return this.adminFail(ip, "Senha atual incorreta");
      this.adminFails.delete(ip);
    } else if (next === null) return null;

    if (next !== null) {
      const pw = next.trim();
      if (pw.length < 4)
        return { status: 400, error: "A senha precisa ter pelo menos 4 caracteres" };
      const pin = this.store.getMeta("pinHash");
      if (pin && verifyPin(pw, pin))
        return {
          status: 400,
          error: "Use uma senha diferente do PIN dos celulares (os funcionários sabem o PIN)",
        };
      this.store.setMeta(ADMIN_KEY, hashPin(pw));
    } else this.store.deleteMeta(ADMIN_KEY);
    this.adminSessions.clear();
    return null;
  }

  /** Senha errada: a cada 5 erros seguidos espera 1, 2, 4, 8... minutos (no máximo 1 hora). */
  private adminFail(ip: string, msg: string): AuthError {
    const now = Date.now();
    const a = this.adminFails.get(ip);
    const fails = (a && now - a.last < DAY_MS ? a.fails : 0) + 1;
    const until = fails % 5 === 0 ? now + Math.min(60, 2 ** (fails / 5 - 1)) * 60_000 : 0;
    this.adminFails.set(ip, { fails, last: now, until });
    return this.adminBlocked(ip) ?? { status: 403, error: msg };
  }

  private adminBlocked(ip: string): AuthError | null {
    const a = this.adminFails.get(ip);
    const left = a ? a.until - Date.now() : 0;
    if (left <= 0) return null;
    const min = Math.ceil(left / 60_000);
    return {
      status: 429,
      error: `Muitas tentativas erradas. Tente de novo em ${min} ${min === 1 ? "minuto" : "minutos"}.`,
    };
  }
}

/**
 * Esqueceu a senha do administrador? Na pasta do sistema:
 *   node dist/server.mjs --remover-senha-admin
 * Funciona com o sistema aberto ou fechado. Depois é só criar outra em Configurações.
 */
export function removeAdminPassword(dataDir: string): "removed" | "none" | "no-data" {
  if (!fs.existsSync(path.join(dataDir, "quick-order.db"))) return "no-data";
  const store = new Store(dataDir);
  try {
    const had = !!store.getMeta(ADMIN_KEY);
    store.deleteMeta(ADMIN_KEY);
    return had ? "removed" : "none";
  } finally {
    store.close();
  }
}
