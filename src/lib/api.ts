import { getDeviceId, getDeviceName } from "./device";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: unknown,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; /** desiste depois de X ms */ timeout?: number } = {},
): Promise<T> {
  let res: Response;
  const ctrl = init.timeout ? new AbortController() : undefined;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), init.timeout) : undefined;
  try {
    res = await fetch(path, {
      signal: ctrl?.signal,
      method: init.method ?? "GET",
      credentials: "same-origin",
      headers: {
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        "X-Device-Id": getDeviceId(),
        "X-Device-Name": encodeURIComponent(getDeviceName()),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Sem conexão com o servidor do restaurante");
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | undefined)?.error ?? `Erro ${res.status}`;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Algo deu errado. Tente novamente.";
