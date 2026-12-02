/**
 * Endereços deste computador na rede local, do mais provável de funcionar
 * nos celulares para o menos provável. O primeiro vira o QR code.
 */
import type { NetworkInterfaceInfo } from "node:os";

/** Placas que não são a rede do restaurante: máquinas virtuais, VPNs, Bluetooth. */
const VIRTUAL =
  /docker|veth|vbox|virtualbox|vmware|vEthernet|wsl|hyper-?v|br-|loopback|bluetooth|hamachi|radmin|zerotier|tailscale|wireguard|nordlynx|openvpn|tap|tun|vpn|utun|ppp|wg\d/i;
/** Nomes típicos do Wi-Fi e do cabo (Windows, macOS e Linux). */
const LAN_NAME = /wi-?fi|wlan|wireless|sem fio|ethernet|^eth|^en\d|^wl/i;

function isPrivate(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export function lanAddresses(
  ifaces: NodeJS.Dict<NetworkInterfaceInfo[]>,
): { name: string; address: string }[] {
  const found: { name: string; address: string; score: number; order: number }[] = [];
  let order = 0;
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list ?? []) {
      if (a.family !== "IPv4" || a.internal) continue;
      // 169.254.x.x = placa sem rede de verdade (não pegou endereço do roteador)
      if (a.address.startsWith("169.254.")) continue;
      let score = 0;
      if (isPrivate(a.address)) score += 4;
      if (LAN_NAME.test(name)) score += 2;
      if (VIRTUAL.test(name)) score -= 10;
      found.push({ name, address: a.address, score, order: order++ });
    }
  }
  return found
    .sort((x, y) => y.score - x.score || x.order - y.order)
    .map(({ name, address }) => ({ name, address }));
}
