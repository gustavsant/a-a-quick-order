/**
 * Rede local deste computador: quais endereços os celulares devem usar,
 * que tipo de conexão é cada placa (Wi-Fi, cabo, ancoragem de celular, VPN)
 * e se um IP está na mesma rede.
 */
import type { NetworkInterfaceInfo } from "node:os";

export type AdapterKind = "wifi" | "ethernet" | "tethering" | "vpn" | "other";

export interface LanAddress {
  /** nome da placa no sistema (ex: "Wi-Fi", "Ethernet 2", "eth0") */
  name: string;
  address: string;
  netmask: string;
  kind: AdapterKind;
}

/** Placas que não são a rede do restaurante: máquinas virtuais, VPNs, Bluetooth. */
const VIRTUAL =
  /docker|veth|vbox|virtualbox|vmware|vEthernet|wsl|hyper-?v|br-|loopback|bluetooth|hamachi|radmin|zerotier|tailscale|wireguard|nordlynx|openvpn|tap|tun|vpn|utun|ppp|wg\d/i;
const WIFI = /wi-?fi|wlan|wireless|sem fio|802\.11|^wl/i;
const ETHERNET = /ethernet|^eth|^en\d|^enp|^eno|gbe|realtek pcie|intel.*connection/i;
/** Celular compartilhando internet pelo cabo USB (Windows mostra a descrição do driver). */
const TETHER_DESC = /remote ndis|rndis|apple mobile device ethernet|android usb|usb tether/i;

function isPrivate(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/**
 * Tipo da placa. `description` vem do Windows (Get-NetAdapter) quando disponível
 * e diferencia, por exemplo, a "Ethernet 2" que na verdade é um celular no USB.
 */
export function classifyAdapter(name: string, address: string, description = ""): AdapterKind {
  const both = `${name} ${description}`;
  if (TETHER_DESC.test(both)) return "tethering";
  // 172.20.10.x = rede do "Acesso Pessoal" do iPhone; 192.168.42.x = ancoragem USB do Android
  if (address.startsWith("172.20.10.") || address.startsWith("192.168.42.")) return "tethering";
  if (VIRTUAL.test(both)) return "vpn";
  if (WIFI.test(both)) return "wifi";
  if (ETHERNET.test(both)) return "ethernet";
  return "other";
}

/**
 * Endereços deste computador na rede local, do mais provável de funcionar
 * nos celulares para o menos provável. O primeiro vira o QR code.
 */
export function lanAddresses(
  ifaces: NodeJS.Dict<NetworkInterfaceInfo[]>,
  descriptions: Record<string, string> = {},
): LanAddress[] {
  const found: (LanAddress & { score: number; order: number })[] = [];
  let order = 0;
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list ?? []) {
      if (a.family !== "IPv4" || a.internal) continue;
      // 169.254.x.x = placa sem rede de verdade (não pegou endereço do roteador)
      if (a.address.startsWith("169.254.")) continue;
      const kind = classifyAdapter(name, a.address, descriptions[name]);
      let score = 0;
      if (isPrivate(a.address)) score += 4;
      if (kind === "wifi" || kind === "ethernet") score += 2;
      if (kind === "tethering") score -= 3;
      if (kind === "vpn") score -= 10;
      found.push({ name, address: a.address, netmask: a.netmask, kind, score, order: order++ });
    }
  }
  return found
    .sort((x, y) => y.score - x.score || x.order - y.order)
    .map(({ name, address, netmask, kind }) => ({ name, address, netmask, kind }));
}

const toInt = (ip: string) =>
  ip.split(".").reduce((n, part) => ((n << 8) | (Number(part) & 255)) >>> 0, 0);

export function isIPv4(ip: string): boolean {
  const parts = ip.trim().split(".");
  return (
    parts.length === 4 &&
    parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255) &&
    !ip.startsWith("0.")
  );
}

/** O IP está na mesma rede (mesma faixa) que esta placa? */
export function sameSubnet(ip: string, a: Pick<LanAddress, "address" | "netmask">): boolean {
  const mask = toInt(a.netmask || "255.255.255.0");
  return (toInt(ip) & mask) === (toInt(a.address) & mask);
}

/** Primeiros números iguais da faixa, para mostrar: "192.168.0.x" */
export function subnetLabel(a: Pick<LanAddress, "address" | "netmask">): string {
  const ip = a.address.split(".");
  const mask = (a.netmask || "255.255.255.0").split(".").map(Number);
  return ip.map((p, i) => (mask[i] === 255 ? p : "x")).join(".");
}
