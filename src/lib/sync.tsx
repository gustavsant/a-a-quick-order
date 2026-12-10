/**
 * Conexão em tempo real com o servidor (Server-Sent Events).
 * Quando outro dispositivo cria/edita uma comanda ou muda as configurações,
 * o servidor avisa e esta tela recarrega só os dados afetados.
 */
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getDeviceId, getDeviceName, isMobileDevice } from "./device";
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

// ------------------------------------------------------------- conexão
/** Sem nenhuma mensagem do servidor por este tempo (ele manda ping a cada 15s): reconecta. */
const STALE_MS = 40_000;
/** Conectando há este tempo sem abrir (pedido preso numa conexão morta): tenta de novo. */
const OPEN_TIMEOUT_MS = 15_000;
const CHANNEL_NAME = "qo-sync";
/** cada aba avisa as outras que está viva */
const HEARTBEAT_MS = 2000;
/** aba que parou de dar sinal (fechou, travou ou foi congelada pelo celular) */
const PEER_TIMEOUT_MS = 7000;

type Relay =
  | { k: "hb"; id: string; since: number; eligible: boolean }
  | { k: "bye"; id: string }
  | { k: "ev"; ev: ServerEvent }
  | { k: "status"; status: ConnectionStatus }
  /** aba nova pedindo o estado atual */
  | { k: "hi" };

interface StreamHandlers {
  onEvent: (ev: ServerEvent) => void;
  onStatus: (s: ConnectionStatus) => void;
  /** voltou depois de cair: pode ter perdido avisos */
  onResync: () => void;
}

interface Stream {
  stop: () => void;
  /** reconecta já se a conexão parece morta (ex: celular voltou do bloqueio) */
  checkNow: () => void;
}

/**
 * Uma conexão SSE com o servidor, que se recupera sozinha:
 * - o navegador reconecta quando a rede cai (EventSource);
 * - se o servidor parar de mandar ping, fecha e abre de novo (conexão "zumbi",
 *   comum quando o Wi-Fi do celular troca ou a tela fica apagada).
 */
function openStream(h: StreamHandlers, opts: { resync?: boolean } = {}): Stream {
  let es: EventSource | null = null;
  let stopped = false;
  let missed = !!opts.resync;
  let lastMsg = Date.now();
  let startedAt = Date.now();
  let retry: ReturnType<typeof setTimeout> | undefined;
  let offlineTimer: ReturnType<typeof setTimeout> | undefined;
  let status: ConnectionStatus = "connecting";

  const setStatus = (s: ConnectionStatus) => {
    if (s === status) return;
    status = s;
    h.onStatus(s);
  };

  const connect = () => {
    if (stopped) return;
    es?.close();
    lastMsg = startedAt = Date.now();
    const params = new URLSearchParams({ deviceId: getDeviceId(), deviceName: getDeviceName() });
    const source = new EventSource(`/api/events?${params}`);
    es = source;
    source.onopen = () => {
      if (es !== source) return;
      lastMsg = Date.now();
      clearTimeout(offlineTimer);
      offlineTimer = undefined;
      setStatus("online");
      if (missed) {
        missed = false;
        h.onResync();
      }
    };
    source.onmessage = (e) => {
      if (es !== source) return;
      lastMsg = Date.now();
      if (status !== "online") setStatus("online");
      try {
        h.onEvent(JSON.parse(e.data as string) as ServerEvent);
      } catch {
        /* ignora */
      }
    };
    source.onerror = () => {
      if (es !== source) return;
      missed = true;
      if (source.readyState === EventSource.CLOSED) {
        clearTimeout(offlineTimer);
        offlineTimer = undefined;
        setStatus("offline");
        clearTimeout(retry);
        retry = setTimeout(connect, 3000);
      } else {
        // o navegador continua tentando sozinho; se não voltar logo, avisa que caiu
        startedAt = Date.now();
        if (status !== "offline") setStatus("connecting");
        offlineTimer ??= setTimeout(() => {
          offlineTimer = undefined;
          if (es?.readyState !== EventSource.OPEN) setStatus("offline");
        }, 4000);
      }
    };
  };

  const reconnect = () => {
    missed = true;
    clearTimeout(retry);
    if (status === "online") setStatus("connecting");
    connect();
  };

  const checkNow = () => {
    if (stopped) return;
    const now = Date.now();
    if (
      !es ||
      es.readyState === EventSource.CLOSED ||
      now - lastMsg > STALE_MS ||
      (es.readyState === EventSource.CONNECTING && now - startedAt > OPEN_TIMEOUT_MS)
    )
      reconnect();
  };

  const watchdog = setInterval(checkNow, 5000);
  connect();
  return {
    checkNow,
    stop: () => {
      stopped = true;
      clearInterval(watchdog);
      clearTimeout(retry);
      clearTimeout(offlineTimer);
      es?.close();
      es = null;
    },
  };
}

/**
 * Navegadores aceitam só 6 conexões abertas por endereço. Se cada aba do
 * sistema prender uma conexão em tempo real (ex: leu o QR code várias vezes e
 * ficou com várias abas), a 7ª aba fica "carregando para sempre". Por isso:
 * - só UMA aba por navegador conversa com o servidor e repassa os avisos para
 *   as outras (BroadcastChannel, que funciona em http:// sem cadeado);
 * - no computador fica com a aba mais antiga (assim continua apitando mesmo
 *   com o sistema em segundo plano);
 * - no celular, só a aba visível: aba em segundo plano ou tela bloqueada solta
 *   a conexão e, ao voltar, reconecta e atualiza tudo.
 * Navegador antigo sem BroadcastChannel: cada aba abre a sua, como antes.
 */
type Peer = { id: string; since: number; eligible: boolean };

/** Quem deve ficar com a conexão: entre as abas que podem, a mais antiga. */
function preferred(a: Peer, b: Peer) {
  if (a.eligible !== b.eligible) return a.eligible;
  if (a.since !== b.since) return a.since < b.since;
  return a.id < b.id;
}

// --------------------------------------------------------------- provider
export function SyncProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const instanceRef = useRef<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let leading = false;
    let ledBefore = false;
    let stream: Stream | null = null;
    let channel: BroadcastChannel | null = null;
    let lastDevices: DeviceInfo[] = [];
    let lastStatus: ConnectionStatus = "connecting";
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let firstDecision: ReturnType<typeof setTimeout> | undefined;
    const peers = new Map<string, Peer & { seen: number }>();
    const me = { id: Math.random().toString(36).slice(2), since: Date.now() };
    const mobile = isMobileDevice();

    const visible = () => document.visibilityState === "visible";
    // no celular, aba escondida não segura conexão (o sistema congela a aba)
    const eligible = () => visible() || !mobile;

    const handle = (ev: ServerEvent) => {
      switch (ev.type) {
        case "hello":
          lastDevices = ev.devices;
          setDevices(ev.devices);
          if (instanceRef.current && instanceRef.current !== ev.instanceId) {
            void qc.invalidateQueries();
          }
          instanceRef.current = ev.instanceId;
          break;
        case "devices":
          lastDevices = ev.devices;
          setDevices(ev.devices);
          break;
        case "orders":
          if (ev.created && ev.created.deviceId !== getDeviceId()) {
            toast(`Comanda #${ev.created.number} aberta`, {
              description: [ev.created.customerName, ev.created.deviceName]
                .filter(Boolean)
                .join(" · "),
            });
            if (leading) beep(); // só uma aba apita
          }
          if (ev.launched && ev.launched.deviceId !== getDeviceId()) {
            const l = ev.launched;
            toast(
              `Comanda #${l.number}: ${l.count} ${l.count === 1 ? "item lançado" : "itens lançados"}`,
              {
                description: [l.customerName, l.deviceName].filter(Boolean).join(" · "),
              },
            );
            if (leading) beep();
          }
          if (ev.merged && ev.merged.deviceId !== getDeviceId()) {
            toast(`Comanda #${ev.merged.from} mesclada na #${ev.merged.to}`, {
              description: ev.merged.deviceName,
            });
          }
          void qc.invalidateQueries({ queryKey: ["orders"] });
          void qc.invalidateQueries({ queryKey: ["order"] });
          void qc.invalidateQueries({ queryKey: ["stats"] });
          break;
        case "settings":
          void qc.invalidateQueries({ queryKey: ["settings"] });
          void qc.invalidateQueries({ queryKey: ["bootstrap"] });
          // senha do administrador criada/trocada/removida em outro aparelho
          void qc.invalidateQueries({ queryKey: ["admin"] });
          break;
        case "print":
          onPrintEvent(ev);
          break;
        case "reset":
          void qc.invalidateQueries();
          break;
        case "ping":
          break;
      }
    };

    const applyStatus = (s: ConnectionStatus) => {
      lastStatus = s;
      setStatus(s);
      // pode ter sido PIN alterado: o Gate confere de novo
      if (s === "offline") void qc.invalidateQueries({ queryKey: ["bootstrap"] });
    };

    const post = (m: Relay) => {
      try {
        channel?.postMessage(m);
      } catch {
        /* canal fechado */
      }
    };
    const sayAlive = () => post({ k: "hb", id: me.id, since: me.since, eligible: eligible() });

    /** Esta aba passa a ter a conexão (e repassa tudo para as outras abas). */
    const startLeading = () => {
      leading = true;
      stream = openStream(
        {
          onEvent: (ev) => {
            handle(ev);
            post({ k: "ev", ev });
          },
          onStatus: (s) => {
            applyStatus(s);
            post({ k: "status", status: s });
          },
          onResync: () => {
            void qc.invalidateQueries();
            post({ k: "ev", ev: { type: "reset" } });
          },
        },
        // assumiu de outra aba (ou voltou do segundo plano): pode ter perdido avisos
        { resync: ledBefore || peers.size > 0 },
      );
      ledBefore = true;
    };

    const stopLeading = () => {
      leading = false;
      stream?.stop();
      stream = null;
    };

    /** Decide se esta aba deve ter a conexão. Todas as abas chegam na mesma resposta. */
    const decide = () => {
      if (disposed) return;
      const now = Date.now();
      for (const [id, p] of peers) if (now - p.seen > PEER_TIMEOUT_MS) peers.delete(id);
      const self: Peer = { ...me, eligible: eligible() };
      let best: Peer = self;
      for (const p of peers.values()) if (preferred(p, best)) best = p;
      const lead = best.id === me.id && self.eligible;
      if (lead && !leading) startLeading();
      else if (!lead && leading) stopLeading();
    };

    if (typeof BroadcastChannel === "undefined") {
      startLeading(); // navegador antigo: conexão própria em cada aba
    } else {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (e: MessageEvent<Relay>) => {
        const m = e.data;
        switch (m.k) {
          case "hb":
            peers.set(m.id, { ...m, seen: Date.now() });
            decide();
            break;
          case "bye":
            peers.delete(m.id);
            decide();
            break;
          case "hi":
            sayAlive();
            if (leading) {
              post({ k: "status", status: lastStatus });
              post({ k: "ev", ev: { type: "devices", devices: lastDevices } });
            }
            break;
          case "ev":
            if (!leading) handle(m.ev);
            break;
          case "status":
            if (!leading) applyStatus(m.status);
            break;
        }
      };
      heartbeat = setInterval(() => {
        sayAlive();
        decide();
      }, HEARTBEAT_MS);
      post({ k: "hi" });
      sayAlive();
      // espera as outras abas responderem antes de decidir (evita abrir e fechar à toa)
      firstDecision = setTimeout(decide, 250);
    }

    // celulares derrubam a conexão quando a tela apaga; confere ao voltar
    const onVisible = () => {
      if (disposed) return;
      sayAlive();
      decide();
      if (visible() && leading) stream?.checkNow();
    };
    const onLeave = () => post({ k: "bye", id: me.id });

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("pagehide", onLeave);
    return () => {
      disposed = true;
      clearInterval(heartbeat);
      clearTimeout(firstDecision);
      onLeave();
      stopLeading();
      channel?.close();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [qc]);

  return <SyncContext.Provider value={{ status, devices }}>{children}</SyncContext.Provider>;
}

/** Quantos aparelhos estão conectados agora. */
export function useDeviceCount() {
  const { devices } = useSync();
  return devices.length;
}
