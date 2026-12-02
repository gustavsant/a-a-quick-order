/** Identidade deste aparelho (fica salva só neste navegador). */
import { uid } from "./format";

const ID_KEY = "qo.deviceId";
const NAME_KEY = "qo.deviceName";
let memoryId: string | undefined;

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* navegação privada etc. */
  }
}

export function getDeviceId(): string {
  let id = get(ID_KEY) ?? memoryId;
  if (!id) {
    id = uid();
    set(ID_KEY, id);
  }
  memoryId = id;
  return id;
}

export function defaultDeviceName(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "Celular Android" : "Tablet Android";
  if (/Windows/i.test(ua)) return "Computador";
  if (/Macintosh/i.test(ua)) return "Mac";
  return "Computador";
}

export function getDeviceName(): string {
  return get(NAME_KEY) || defaultDeviceName();
}

export function setDeviceName(name: string) {
  set(NAME_KEY, name.trim());
}

export function isMobileDevice(): boolean {
  return (
    typeof navigator !== "undefined" && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
  );
}
