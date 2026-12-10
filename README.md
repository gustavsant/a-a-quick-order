# Quick Order — comandas para o seu restaurante

Sistema de comandas que roda **no computador do restaurante**, sem depender de internet ou de
serviço na nuvem:

- **O PC é o servidor.** Ele guarda os dados (banco SQLite local), serve o site e fala direto
  com a impressora térmica.
- **Os celulares são terminais.** Conectados no mesmo Wi-Fi, abrem o sistema pelo navegador e
  fazem pedidos. Tudo que muda em um aparelho aparece **na hora** em todos os outros.
- **Comanda aberta (conta do hóspede).** A comanda é aberta uma vez e vai acumulando o consumo:
  lance itens quando quiser, altere quantidades, cancele itens — até o hóspede pagar, mesmo dias
  depois.
- **Impressão direta.** Pedidos da cozinha e a conferência saem na impressora térmica sem abrir a
  janela de impressão — inclusive quando lançados no celular.
- **Cada instalação é um restaurante.** Nome, logo, cor, cardápio e impressora são configurados
  pela própria tela. Para outro restaurante, é só instalar outra cópia.
- **Cardápio digital para os clientes.** Uma página com banner, logo e todos os pratos (com foto,
  em português e inglês) que o cliente abre pelo QR code da mesa.

```
  Celular (garçom) ──┐                               ┌── Impressora térmica (USB ou rede)
  Celular (caixa)  ──┼── Wi-Fi ── PC do restaurante ─┤
  Tablet ────────────┘            (servidor + banco) └── data/quick-order.db
```

## Como funciona a comanda

1. **Nova Comanda** — informe o hóspede, quarto ou mesa. Pode já lançar o primeiro pedido ou
   abrir vazia. Não se paga aqui e nada é impresso além do pedido da cozinha.
2. **Lançar itens** — na página da comanda (ou em **Abertas → Lançar**), toque nos itens do
   cardápio ou **digite na busca** do cardápio (nome, categoria ou nome em inglês; sem precisar
   de acento: "file" acha "Filé à parmegiana"). No computador, **Enter** adiciona o primeiro
   resultado. Itens marcados como **"Para cozinha"** abrem o campo de observação ("sem sal",
   "bem passado"…). Ao confirmar, sai o **Pedido** na impressora.
3. **Alterar / cancelar** — toque num item da comanda para mudar a quantidade, a observação ou
   cancelar. Se for item da cozinha, ela recebe o acréscimo, a alteração ou o **CANCELAMENTO**.
4. **Conferência** — quando o hóspede for pagar, imprima a conferência: valores unitários,
   totais, subtotal, taxa de serviço e, em destaque, o **total com serviço**. O sistema pergunta
   o idioma: **Português** ou **English** (para hóspedes estrangeiros).
5. **Fechar conta** — escolha a forma de pagamento (e se cobra a taxa de serviço). A comanda vai
   para o histórico; dá para reabrir se precisar.

### Self service por kg

Em **Configurações → Cardápio**, ligue **"Vendido por kg"** no item (ex.: "Self service") e
coloque o **preço do kg**. Ao lançar, o sistema pede o **peso do prato** e calcula o valor:

- digite como aparece na balança, em kg com vírgula — **0,452** — ou em gramas — **452**;
- a tela mostra a conta antes de confirmar: _0,452 kg × R$ 69,90 = R$ 31,59_;
- cada prato fica separado na comanda, com o seu peso. Para corrigir, toque no prato e mude o
  peso: o valor é recalculado;
- na conferência sai uma linha por prato: `0,452 kg x 69,90/kg   R$ 31,59` (em inglês,
  `0.452 kg x 69.90/kg`).

O valor é sempre calculado no computador do restaurante (peso × preço do kg, arredondado em
centavos), aceita até 50 kg por prato e avisa quando o peso parece pequeno demais (menos de
50 g — provavelmente faltou a vírgula).

### Mesclar comandas

Quando duas contas viram uma só (o hóspede do quarto 12 jantou com o do 14, a mesa 3 juntou com a
5…), dá para **mesclar**: na página da comanda, menu **⋮ → "Mesclar com outra comanda"**, ou em
**Abertas → Mesclar** (aparece quando há 2 ou mais comandas abertas).

São **duas confirmações**, para ninguém mesclar a conta errada:

1. **Escolher** — toque na outra comanda. A tela mostra qual **sai e é encerrada** e qual **fica
   com tudo**, com o total que vai ficar (e com serviço). Se estiver ao contrário, toque em
   **Inverter**.
2. **Confirmar** — um resumo final ("os N itens da #X passam para a #Y") com o aviso de que **não
   dá para desfazer**. O botão **Sim, mesclar** fica travado por 2 segundos, para evitar toque
   duplo. **Voltar** retorna à escolha sem perder nada.

O que acontece: os itens passam para a comanda que fica (marcados com **"da #N"**), as observações
são juntadas e a outra comanda é encerrada com o aviso **"Mesclada na #N"** e um atalho para a
comanda de destino. **Nada é impresso na cozinha** (os pedidos já saíram). Os outros aparelhos
são avisados na hora.

A comanda que saiu **não fica zerada**: ela continua mostrando os itens e o valor que tinha
("Transferido para a #N"), na página dela e no **Histórico** ("R$ 55,00 — foi para a #1"). É só
para consulta: esse valor não entra de novo nas somas, porque quem cobra é a comanda de destino.

### Duas impressões

| Impressão       | Quando sai                                                             | O que mostra                                                                                       |
| --------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Pedido**      | Automaticamente ao lançar itens "Para cozinha" (ou reimpressão manual) | Só os itens da cozinha, em letra grande, com as observações. **Sem valores.**                      |
| **Conferência** | Quando alguém pede (botão "Imprimir conferência")                      | Itens com valor unitário e total, subtotal, taxa de serviço e o **total com serviço** em destaque. |

A taxa de serviço (padrão 10%) é configurada em **Configurações → Restaurante**. O que vai para a
cozinha é marcado em **Configurações → Cardápio → "Para cozinha"**.

**Conferência em inglês:** toda vez que se imprime uma conferência (em qualquer tela), o sistema
pergunta _Português_ ou _English_. Em inglês saem "BILL", "Service charge (10%)", "TOTAL INCL.
SERVICE (10%)" e os itens com o **nome em inglês** cadastrado em **Configurações → Cardápio**
(campo opcional; sem ele, sai o nome em português). A frase final em inglês fica em
**Configurações → Restaurante**.

### Gorjetas (taxa de serviço)

No **Dashboard**, o quadro **Gorjetas** soma a taxa de serviço (os 10%) de todos que **pagaram**
a taxa, com totais **por dia, por semana ou por mês**:

- escolha o período pelas datas (**De** / **Até**) ou pelos atalhos **Hoje**, **Esta semana**,
  **Este mês**, **Mês passado**, **Últimos 3 meses** e **Este ano**;
- em **Somar por**, escolha **Dia**, **Semana** (segunda a domingo) ou **Mês**; aparece a lista com
  o total de cada um e o total do período no final;
- mostra o **total de gorjetas**, quantas contas **pagaram** e quantas **não pagaram** a taxa, a
  porcentagem de quem pagou, o consumo sobre o qual a taxa foi cobrada, a média por conta e quanto
  entrou por **PIX, cartão e espécie**.

**Marcar se o cliente pagou os 10%** — vale para qualquer comanda **paga**, nova ou antiga: abra a
comanda (pelo **Histórico**) e use a chave **Cliente pagou os 10%**. Ligada, a taxa entra nas
gorjetas; desligada, não entra. O total da comanda acompanha.

**Contas antigas** — comandas pagas antes de o sistema guardar a taxa aparecem no quadro como
**contas pagas sem registro da taxa**. Toque em **Marcar contas** e diga, uma a uma ou todas de uma
vez, se pagaram ou não; a partir daí elas entram na soma.

A gorjeta conta no dia em que a conta foi **paga**. Comandas abertas, canceladas ou reabertas não
entram. Os números se atualizam sozinhos quando alguém fecha uma conta.

### Análise de vendas (Dashboard)

No topo do **Dashboard** ficam as vendas de **hoje**, dos **últimos 7 dias**, do **mês** e quanto
está **em aberto agora** (comandas abertas). Mais abaixo, a **Análise do período** mostra o que
vende bem, o que sai pouco e quanto saiu de cada produto. Escolha o período pelos atalhos
(**Hoje**, **7 dias**, **30 dias**, **Este mês**, **Mês passado**, **Este ano**) ou pelas datas
**De** / **Até**:

- **Faturamento, comandas pagas, ticket médio e itens vendidos**, cada um com a variação (▲/▼ %)
  em relação ao período anterior do mesmo tamanho;
- **Destaques** em frases curtas: o que mais fatura, o que mais sai, quantos produtos fazem 80% do
  faturamento, o que mais cresceu e o que mais caiu, o dia da semana mais forte, o horário de pico,
  o self service (kg e peso médio do prato) e quantos itens do cardápio não venderam;
- **Mais vendidos** (top 10 por R$ ou por quantidade) e **Por categoria**;
- **Vendas por dia**, **Dia da semana** (média por dia) e **Horário dos pedidos** (itens lançados
  por hora);
- **Saem pouco**: os que menos venderam e os itens do cardápio que **não venderam** no período, com
  a data da última venda;
- **Formas de pagamento** e **Self service por kg** (peso vendido, pratos, peso e valor médios);
- **Todos os produtos**: quantidade, faturamento, % do total, variação, em quantas comandas apareceu
  e a **curva ABC** (A = os que fazem 80% do faturamento, B = os próximos 15%, C = o resto). Dá para
  buscar, ordenar e baixar em **planilha** (CSV, abre no Excel).

Todo gráfico tem o botão de **tabela** no canto para ver os números exatos. Os valores são de
consumo (sem a taxa de serviço) e contam no dia em que a conta foi **paga**. Itens de **preço
livre** aparecem pelo nome digitado.

### Senha do administrador

Para que só o dono (ou quem ele escolher) veja quanto o restaurante vende, crie uma **senha do
administrador**: no Dashboard, botão **Proteger com senha**, ou em **Configurações → Aparelhos →
Senha do administrador**.

- Com a senha, o **Dashboard** (vendas, gorjetas e análises) e o **backup** (Configurações →
  Backup) só abrem depois de digitar a senha — em **todos os aparelhos, inclusive no computador do
  caixa**. (O PIN dos celulares é outra coisa: o computador-servidor nunca pede PIN.)
- Depois de digitar, ele **bloqueia sozinho** ao sair do Dashboard, ao fechar ou recarregar a
  página e depois de **5 minutos sem mexer**. Também tem o botão **Bloquear**.
- O resto continua livre para a equipe: abrir e fechar comandas, imprimir, Histórico e marcar se
  o cliente pagou os 10%.
- Errou a senha 5 vezes seguidas: aquele aparelho espera 1 minuto (e mais, se continuar errando).
- Para **trocar** ou **remover** a senha é preciso digitar a atual. Trocar a senha bloqueia o
  Dashboard em todos os aparelhos.
- Use uma senha que a equipe não saiba — o sistema não aceita a mesma do PIN dos celulares. No
  computador, o navegador não oferece para "salvar a senha".
- A senha não vai junto no arquivo de backup: num computador novo, crie de novo.

**Esqueceu a senha?** No computador do restaurante, abra a pasta do sistema (a que tem o
`iniciar.bat`), clique na barra de endereço da pasta, digite `cmd` e aperte Enter. Na janela preta
que abrir, digite o comando abaixo e aperte Enter:

```
node dist\server.mjs --remover-senha-admin
```

A senha é apagada (pode ser com o sistema aberto) e o Dashboard volta a abrir sem senha; depois é
só criar uma nova. No Linux/macOS, dentro da pasta: `node dist/server.mjs --remover-senha-admin`.

## Cardápio digital (para os clientes)

Uma página com o cardápio para o cliente abrir no celular pelo QR code: o **banner**, o **logo**, o
nome do restaurante e, logo abaixo, **todos os pratos** com foto, descrição e preço, separados por
categoria. Tocando no prato, a foto abre grande. Tem busca e botão **PT / EN** (abre em inglês
sozinho no celular de quem usa o aparelho em inglês).

- **Categorias sempre à mão:** a barra com as abas das categorias **fica presa no topo** enquanto o
  cliente rola; a aba da vez se destaca e acompanha a rolagem. O botão de quadradinhos ao lado
  abre **todas as categorias** de uma vez, em quadros com foto e quantidade de itens.
- **Capa da categoria (opcional):** uma foto larga no começo da categoria, com o nome por cima.
  Sem capa, a categoria mostra o nome grande com a quantidade de itens.
- **Preço em destaque:** o valor aparece grande, com o "R$" menor ao lado.
- **Animações:** o topo entra suave, os pratos aparecem conforme o cliente rola e as janelas
  sobem de baixo. Quem liga "reduzir movimento" no celular vê tudo parado. O botão **voltar** do
  celular fecha a janela aberta, sem sair do cardápio.

Tudo é configurado no próprio sistema:

- **Configurações → Cardápio digital**: liga/desliga, QR code, banner, logo, frase e informações
  (horário, formas de pagamento), ordem, capa e nome em inglês das categorias, Wi-Fi dos clientes e
  a publicação na internet. Ao lado aparece a prévia de como fica no celular.
- **Configurações → Cardápio**: em cada prato, **Foto e descrição** (em português e inglês) e a
  opção **Aparece no cardápio digital**. Nomes e preços são os mesmos das comandas: mudou lá, muda
  no cardápio na hora. Itens de preço livre não aparecem.

Pode usar as fotos do celular: o sistema reduz antes de guardar, para abrir rápido no 4G.

### QR code nas mesas

**Imprimir QR code para as mesas** monta uma folha A4 com 4 cartões para recortar: logo, nome, o QR
code do cardápio e, se o Wi-Fi dos clientes estiver preenchido, um segundo QR code que conecta o
celular no Wi-Fi sozinho. Imprima na impressora comum (não na térmica), em tamanho real.

### No Wi-Fi do restaurante ou na internet

- **Sem publicar**, o cardápio abre pelo endereço do computador (ex.:
  `http://192.168.0.15/cardapio`): só para quem está **no Wi-Fi do restaurante** e com o computador
  ligado. Defina um **PIN** em Configurações → Aparelhos — sem ele, um cliente no Wi-Fi que apagar o
  `/cardapio` do endereço abre o sistema. Se o IP do computador mudar, imprima os QR codes de novo.
- **Publicado na internet** (opcional e grátis), abre de qualquer lugar: 4G, Instagram, Google Maps.
  1. Em **Cardápio digital → Publicar na internet**, clique em **Baixar site do cardápio (.zip)**.
  2. Abra [app.netlify.com/drop](https://app.netlify.com/drop) e arraste o arquivo baixado (se não
     aceitar, descompacte e arraste a pasta).
  3. Crie a conta grátis (ou entre) para guardar o site: sem conta, ele é apagado em pouco tempo.
  4. Cole o endereço do site (algo como `https://nome.netlify.app`) no sistema e salve. O QR code
     passa a abrir esse endereço.

  A cópia da internet **não muda sozinha**: mudou pratos, preços ou fotos, baixe o site de novo e
  arraste no seu site no Netlify (aba _Deploys_). O site tem só o cardápio — nenhum dado das
  comandas vai para a internet.

## Instalação (Windows)

1. Instale o **Node.js LTS** (versão 22.13 ou mais nova): https://nodejs.org
2. Copie o pacote **`QuickOrder-v2.10.0.zip`** para o computador do restaurante e extraia onde quiser,
   por exemplo `C:\QuickOrder`. (Para gerar o pacote a partir do código: `npm run package`.)
3. Dê dois cliques em **`iniciar.bat`**.
   - Se o Windows perguntar sobre o firewall, marque **redes privadas e públicas** e clique em
     **Permitir**. Se clicou em "Cancelar" sem querer, use o botão **Liberar no firewall** em
     Configurações → Aparelhos → Diagnóstico de conexão.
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
- Para esconder as vendas da equipe, use a [senha do administrador](#senha-do-administrador).
- Dê um nome a cada aparelho ("Celular do caixa") — ele aparece nas comandas e na lista de
  aparelhos conectados.
- O endereço não tem mais o `:3000` quando a porta 80 do computador está livre:
  `http://192.168.0.15`.
- **Endereço fixo:** o sistema também responde por um nome, como
  `http://pousada-vale-azul.local` (aparece em Configurações → Aparelhos). Ele continua valendo
  mesmo se o roteador trocar o IP do computador — bom para salvar na tela de início do iPhone.
  (Em Android antigo pode não funcionar; aí use o endereço com números.)
- Ou configure no roteador um **IP fixo** (reserva de DHCP) para o computador.

### Celular não conecta?

Abra **Configurações → Aparelhos → Diagnóstico de conexão** no computador do caixa. Ele mostra:

- **A rede do computador** — e avisa se ele está recebendo internet de um celular pelo cabo USB
  (ancoragem). Nessa ligação os outros celulares **não** conseguem chegar no computador.
- **Firewall do Windows** — se estiver bloqueando, o botão **Liberar no firewall** resolve (o
  Windows pede permissão de administrador uma vez).
- **Quem tentou entrar** — todo celular que chega no computador aparece aqui na hora, com o
  modelo e até onde foi (abriu a página, iniciou, está ao vivo, parou no PIN, deu erro, navegador
  antigo). **Se o celular não aparece na lista, o problema é a rede**: outro Wi-Fi (ex: rede de
  visitantes), dados móveis ou VPN ligados, ou roteador que isola os aparelhos.
- **Testar um celular** — digite o IP do celular (iPhone: Ajustes → Wi-Fi → (i); Android:
  Configurações → Wi-Fi → a rede) e o sistema diz se ele está na mesma rede e se o computador o
  encontra.
- **Plano B** — quando o roteador não deixa os aparelhos se verem: usar a rede principal,
  desligar o "isolamento de AP", ou ligar o **Hotspot móvel do Windows** e conectar os celulares
  nele.

Também ajuda:

- Celular muito desatualizado não abre o sistema (precisa de **iOS 16.4+** ou Chrome 111+): ele
  mostra a mensagem "Este celular está desatualizado".
- Várias abas do sistema abertas no mesmo celular não travam mais: só uma conversa com o servidor
  e repassa para as outras.
- Se a conexão de um celular "morrer" sem avisar (Wi-Fi trocou, tela apagou), ele percebe e
  reconecta sozinho.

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

Com **"Imprimir pedidos da cozinha automaticamente"** ligado (padrão), todo item da cozinha
lançado — no PC ou no celular — sai na impressora na hora. A conferência só imprime quando alguém
pedir. Se a impressora falhar (sem papel, desligada), todos os aparelhos recebem o aviso.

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
- Backup manual (arquivo `.json` com tudo, inclusive as fotos do cardápio digital) em
  **Configurações → Backup** (com [senha do administrador](#senha-do-administrador), pede a senha).

## Atualizar

Não precisa reinstalar nem configurar de novo, e **nenhum dado é perdido**:

1. Feche a janela do servidor (a preta, do `iniciar.bat`).
2. Extraia o pacote novo **por cima da mesma pasta** `QuickOrder` (confirme "substituir arquivos").
   O pacote não contém a pasta `data/`, então comandas, cardápio, impressora, logo e aparelhos
   ficam como estavam.
3. Rode o `iniciar.bat` de novo.

Por segurança, na primeira vez que a versão nova abre ela faz uma cópia do banco em
`data/backups/antes-da-atualizacao-…db`. Os celulares não precisam de nada: atualizam sozinhos ao
recarregar a página.

Só o computador-servidor recebe a atualização. Se estiver usando o código do GitHub em vez do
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
