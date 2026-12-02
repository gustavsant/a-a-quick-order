# Quick Order — comandas para o seu restaurante

Sistema de comandas que roda **no computador do restaurante**, sem depender de internet ou de
serviço na nuvem:

- **O PC é o servidor.** Ele guarda os dados (banco SQLite local), serve o site e fala direto
  com a impressora térmica.
- **Os celulares são terminais.** Conectados no mesmo Wi-Fi, abrem o sistema pelo navegador e
  fazem pedidos. Tudo que muda em um aparelho aparece **na hora** em todos os outros.
- **Impressão direta.** A comanda sai na impressora térmica sem abrir a janela de impressão —
  inclusive quando o pedido foi feito no celular.
- **Cada instalação é um restaurante.** Nome, logo, cor, cardápio e impressora são configurados
  pela própria tela. Para outro restaurante, é só instalar outra cópia.

```
  Celular (garçom) ──┐                               ┌── Impressora térmica (USB ou rede)
  Celular (caixa)  ──┼── Wi-Fi ── PC do restaurante ─┤
  Tablet ────────────┘            (servidor + banco) └── data/quick-order.db
```

## Instalação (Windows)

1. Instale o **Node.js LTS** (versão 22.13 ou mais nova): https://nodejs.org
2. Copie o pacote **`QuickOrder-v2.0.0.zip`** para o computador do restaurante e extraia onde quiser,
   por exemplo `C:\QuickOrder`. (Para gerar o pacote a partir do código: `npm run package`.)
3. Dê dois cliques em **`iniciar.bat`**.
   - Se o Windows perguntar sobre o firewall, **permita em redes privadas** — senão os celulares
     não conseguem conectar.
4. O navegador abre sozinho em `http://localhost:3000` com o **assistente de configuração**:
   nome do restaurante, logo, cor e cardápio.

O pacote já vem compilado: não precisa de internet nem de `npm install`. Se você baixou o código
direto do GitHub (_Code → Download ZIP_), o `iniciar.bat` também funciona — na primeira vez ele
instala e compila sozinho (precisa de internet, leva 1–2 minutos).

Deixe a janela preta aberta enquanto o restaurante estiver funcionando (pode minimizar).

**Iniciar junto com o Windows:** aperte `Win + R`, digite `shell:startup` e coloque ali um atalho
para o `iniciar.bat`.

### Linux / macOS

```bash
./iniciar.sh
```

## Conectar os celulares

Em **Configurações → Aparelhos** aparece um QR code (ele também aparece na janela do servidor).
No celular, conectado no **mesmo Wi-Fi** do computador, aponte a câmera e abra o link. Use
"Adicionar à tela inicial" para ter um ícone de app com o logo do restaurante.

Dicas:

- Defina um **PIN de acesso** (Configurações → Aparelhos) para que clientes no Wi-Fi do restaurante não
  abram o sistema. O celular pede o PIN só uma vez; o PC-servidor nunca pede.
- Dê um nome a cada aparelho ("Celular do caixa") — ele aparece nas comandas e na lista de
  aparelhos conectados.
- Configure no roteador um **IP fixo** (reserva de DHCP) para o computador, assim o endereço
  salvo nos celulares não muda.

## Impressora térmica

Em **Configurações → Impressora**:

| Tipo                         | Quando usar                                                                                                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **USB / instalada neste PC** | Impressora ligada no computador-servidor. Ela precisa estar instalada no Windows (driver do fabricante, ou o driver **"Generic / Text Only"**). O sistema envia os dados direto em modo RAW. |
| **Impressora de rede**       | Impressora com cabo de rede ou Wi-Fi. Informe o IP (aparece no auto-teste: segure o botão FEED ao ligar). A porta quase sempre é 9100.                                                       |
| **Avançado**                 | Impressora Bluetooth/serial pareada como porta COM (`\\.\COM3`) ou dispositivo no Linux (`/dev/usb/lp0`).                                                                                    |
| **Janela do navegador**      | Sem impressão direta — usa a janela de impressão do aparelho, como antes.                                                                                                                    |

Use **Imprimir teste**. Se os acentos saírem trocados, mude a opção **Acentuação**
(CP850 → CP860 → Sem acentos). Funciona com impressoras ESC/POS de 58 mm e 80 mm (Epson, Elgin,
Bematech, Knup, Tanca, POS-58/80 genéricas…).

Ative **"Imprimir toda comanda nova automaticamente"** para que todo pedido feito nos celulares
saia na cozinha/balcão na hora. Se a impressora falhar (sem papel, desligada), todos os aparelhos recebem
o aviso.

## Outro restaurante / nova instância

Cada pasta instalada é um restaurante independente: os dados ficam em `data/` dentro dela.

- **Outro computador:** instale a pasta lá e rode o `iniciar.bat` — começa do zero com o
  assistente. Para levar cardápio, logo e visual de um restaurante existente, use
  **Configurações → Backup → Baixar backup** no antigo e **"Só configurações e produtos"** no
  novo (dá para fazer isso direto no assistente).
- **Mudar de computador mantendo tudo:** baixe o backup completo e use **"Restaurar tudo"** no
  computador novo (ou copie a pasta `data/`).
- **Dois restaurantes no mesmo computador:** copie a pasta inteira e rode a segunda numa porta
  diferente: `set PORT=3001` antes do `iniciar.bat`, ou `node dist/server.mjs --port 3001`.

Opções do servidor: `--port 3000` (ou `PORT`), `--data ./data` (ou `DATA_DIR`) e `--open` (abre o
navegador).

## Veio da versão antiga?

A versão anterior guardava as comandas dentro do navegador de cada aparelho. Para trazer comandas,
produtos, nome e logo: **Configurações → Backup → Trazer dados da versão antiga** (também aparece
no assistente inicial). Arraste o botão **"Exportar Quick Order antigo"** para a barra de
favoritos, abra o site antigo no navegador onde as comandas foram feitas, clique no favorito e
importe o arquivo baixado. A numeração continua de onde parou, e importar de novo não duplica
comandas.

## Dados e backup

- Banco: `data/quick-order.db` (SQLite).
- Cópia automática por dia em `data/backups/` (mantém os últimos 30 dias).
- Backup manual (arquivo `.json` com tudo) em **Configurações → Backup**.

## Atualizar

Feche a janela do servidor, extraia o pacote novo por cima da pasta (a pasta `data/`, com as
comandas, é mantida) e rode o `iniciar.bat` de novo. Se estiver usando o código do GitHub em vez do
pacote, apague também a pasta `dist/` para ele recompilar.

## Desenvolvimento

```bash
npm install
npm run dev        # site + API + sincronização + impressão, com recarga automática
npm run build      # gera dist/client (site) e dist/server.mjs (servidor, sem dependências)
npm run package    # build + release/QuickOrder-vX.zip pronto para instalar em outro computador
npm start          # roda a versão compilada
npm run typecheck
```

Estrutura:

- `src/` — site (React + TanStack Router + React Query). `src/lib/receipt.ts` define o layout do
  recibo, usado tanto na prévia quanto na impressão.
- `server/` — servidor Node sem dependências nativas: `db.ts` (SQLite via `node:sqlite`),
  `api.ts` (rotas), `events.ts` (tempo real via Server-Sent Events), `printer/` (ESC/POS e envio
  para a impressora), `vite-plugin.ts` (monta a API dentro do `npm run dev`).

Observação: como os celulares acessam por `http://IP` (sem HTTPS), o navegador não libera a
leitura da área de transferência — no celular, o botão "Colar do WhatsApp" abre o campo de texto
para você colar manualmente (os itens são reconhecidos ao colar).
