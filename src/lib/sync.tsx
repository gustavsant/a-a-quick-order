/**
 * Conexão em tempo real com o servidor (Server-Sent Events).
 * Quando outro dispositivo cria/edita uma comanda ou muda as configurações,
 * o servidor avisa e esta tela recarrega só os dados afetados.
 */
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getDeviceId, getDeviceName } from "./device";
import type { DeviceInfo, PrintJob, ServerEvent } from "./types";

export type ConnectionStatus = "connecting" | "online" | "offline";

interface SyncState {
  status: ConnectionStatus;
  devices: DeviceInfo[];
}

const SyncContext = createContext<SyncState>({ status: "connecting", devices: [] });

export const useSync = () => useContext(SyncContext);

// ------------------------------------------------------------------ bip
let audio: AudioContext | undefined;
function beep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === "suspended") void audio.resume();
    const t = audio.currentTime;
    for (const [i, f] of [880, 1320].entries()) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.14 + 0.13);
      o.connect(g).connect(audio.destination);
      o.start(t + i * 0.14);
      o.stop(t + i * 0.14 + 0.14);
    }
  } catch {
    /* sem áudio */
  }
}

// ---------------------------------------------------- avisos de impressão
const pendingPrints = new Map<string, ReturnType<typeof setTimeout>>();
/** últimos resultados recebidos, para o caso do aviso chegar antes da resposta do POST */
const recentResults = new Map<string, { job: PrintJob; at: number }>();

/**
 * Mostra "Imprimindo..." até o servidor avisar o resultado.
 * `since`: momento em que o pedido de impressão foi feito.
 */
export function trackPrint(key: string, label: string, since = Date.now()) {
  const id = `print-${key}`;
  const early = recentResults.get(key);
  if (early && early.at >= since) {
    showPrintResult(early.job);
    return;
  }
  toast.loading(`Imprimindo ${label}…`, { id });
  clearTimeout(pendingPrints.get(id));
  pendingPrints.set(
    id,
    setTimeout(() => {
      pendingPrints.delete(id);
      toast.dismiss(id);
    }, 30_000),
  );
}

/** chave do aviso: cada pedido da cozinha e a conferência têm o seu */
export const printKey = (
  orderId: string,
  kind: "pedido" | "conferencia" = "conferencia",
  n?: number,
) => (kind === "pedido" ? `${orderId}:p${n ?? ""}` : `${orderId}:c`);

function onPrintEvent(ev: Extract<ServerEvent, { type: "print" }>) {
  const { job } = ev;
  if (!job.orderId || job.kind === "teste") return; // teste: quem pediu já recebe a resposta
  const key = printKey(job.orderId, job.kind === "pedido" ? "pedido" : "conferencia", job.ticket);
  recentResults.set(key, { job, at: Date.now() });
  if (recentResults.size > 50) recentResults.delete(recentResults.keys().next().value!);
  showPrintResult(job);
}

function printLabel(job: PrintJob) {
  return job.kind === "pedido"
    ? `pedido ${job.ticket} da comanda #${job.orderNumber}`
    : `conferência da comanda #${job.orderNumber}`;
}

function showPrintResult(job: PrintJob) {
  const mine = job.deviceId === getDeviceId();
  const key = printKey(job.orderId!, job.kind === "pedido" ? "pedido" : "conferencia", job.ticket);
  const id = `print-${key}`;
  const label = printLabel(job);
  clearTimeout(pendingPrints.get(id));
  pendingPrints.delete(id);
  if (job.status === "done") {
    if (mine) toast.success(`${label[0].toUpperCase()}${label.slice(1)} impresso`, { id });
  } else {
    // erros de impressão aparecem em todos os aparelhos (ex: impressora sem papel)
    toast.error(`Falha ao imprimir ${label}`, {
      id,
      description: job.error,
      duration: 8000,
    });
  }
}

// --------------------------------------------------------------- provider
export function SyncProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const instanceRef = useRef<string | null>(null);

  useEffect(() => {
    let es: EventSource | null = null;
    let missedEvents = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let offlineTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const handle = (ev: ServerEvent) => {
      switch (ev.type) {
        case "hello":
          setDevices(ev.devices);
          if (instanceRef.current && instanceRef.current !== ev.instanceId) {
            void qc.invalidateQueries();
          }
          instanceRef.current = ev.instanceId;
          break;
        case "devices":
          setDevices(ev.devices);
          break;
        case "orders":
          if (ev.created && ev.created.deviceId !== getDeviceId()) {
            toast(`Comanda #${ev.created.number} aberta`, {
              description: [ev.created.customerName, ev.created.deviceName]
                .filter(Boolean)
                .join(" · "),
            });
            beep();
          }
          if (ev.launched && ev.launched.deviceId !== getDeviceId()) {
            const l = ev.launched;
            toast(
              `Comanda #${l.number}: ${l.count} ${l.count === 1 ? "item lançado" : "itens lançados"}`,
              {
                description: [l.customerName, l.deviceName].filter(Boolean).join(" · "),
              },
            );
            beep();
          }
          void qc.invalidateQueries({ queryKey: ["orders"] });
          void qc.invalidateQueries({ queryKey: ["order"] });
          void qc.invalidateQueries({ queryKey: ["stats"] });
          break;
        case "settings":
          void qc.invalidateQueries({ queryKey: ["settings"] });
          void qc.invalidateQueries({ queryKey: ["bootstrap"] });
          break;
        case "print":
          onPrintEvent(ev);
          break;
        case "reset":
          void qc.invalidateQueries();
          break;
      }
    };

    const connect = () => {
      if (disposed) return;
      const params = new URLSearchParams({ deviceId: getDeviceId(), deviceName: getDeviceName() });
      es = new EventSource(`/api/events?${params}`);
      es.onopen = () => {
        clearTimeout(offlineTimer);
        offlineTimer = undefined;
        setStatus("online");
        if (missedEvents) {
          // ficou desconectado: pode ter perdido avisos, recarrega tudo
          missedEvents = false;
          void qc.invalidateQueries();
        }
      };
      es.onmessage = (e) => {
        try {
          handle(JSON.parse(e.data) as ServerEvent);
        } catch {
          /* ignora */
        }
      };
      es.onerror = () => {
        missedEvents = true;
        if (es?.readyState === EventSource.CLOSED) {
          clearTimeout(offlineTimer);
          offlineTimer = undefined;
          setStatus("offline");
          // pode ter sido PIN alterado: o Gate confere de novo
          void qc.invalidateQueries({ queryKey: ["bootstrap"] });
          clearTimeout(retry);
          retry = setTimeout(connect, 3000);
        } else {
          // o navegador continua tentando sozinho; se não voltar logo, avisa que caiu
          setStatus((s) => (s === "offline" ? s : "connecting"));
          if (!offlineTimer) {
            offlineTimer = setTimeout(() => {
              offlineTimer = undefined;
              if (es?.readyState !== EventSource.OPEN) setStatus("offline");
            }, 4000);
          }
        }
      };
    };

    // celulares derrubam a conexão quando a tela apaga; reconecta ao voltar
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (!es || es.readyState === EventSource.CLOSED) {
        clearTimeout(retry);
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      disposed = true;
      clearTimeout(retry);
      clearTimeout(offlineTimer);
      es?.close();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [qc]);

  return <SyncContext.Provider value={{ status, devices }}>{children}</SyncContext.Provider>;
}

/** Quantos aparelhos estão conectados agora. */
export function useDeviceCount() {
  const { devices } = useSync();
  return devices.length;
}
