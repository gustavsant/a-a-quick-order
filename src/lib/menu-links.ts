import { cleanPublicUrl } from "./digital-menu";
import { useServerInfo, useSettings } from "./queries";

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Endereços do cardápio digital:
 *  - local: na rede do restaurante, pelo IP (o nome ".local" não abre em muitos Android);
 *  - internet: o site publicado (Configurações → Cardápio digital), se houver.
 */
export function useMenuLinks() {
  const settings = useSettings();
  const { data: info } = useServerInfo();
  const here =
    typeof location !== "undefined" &&
    IPV4.test(location.hostname) &&
    !location.hostname.startsWith("127.")
      ? location.origin
      : undefined;
  const base = here ?? info?.urls[0];
  return {
    local: base ? `${base}/cardapio` : undefined,
    internet: cleanPublicUrl(settings.menu.publicUrl),
    loading: !info,
  };
}
