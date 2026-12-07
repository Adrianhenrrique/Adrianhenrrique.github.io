# ⚡ Transferência Rápida

Troca arquivos entre celular e PC pelo navegador, direto na rede local (sem nuvem, sem limite de tamanho).
Funciona nos dois sentidos, pelo Wi-Fi ou pelo cabo USB.

## Como usar
1. Instale o **Node.js LTS** (https://nodejs.org), caso ainda não tenha.
2. Dê dois cliques em **`iniciar.bat`**. A página abre sozinha no PC.
   - Na primeira vez, o Windows pergunta sobre o firewall: marque **Redes privadas** e permita.
3. No celular, leia o **QR code** que aparece na página do PC. Pronto.

- **Celular → PC:** toque em "Toque para escolher arquivos". Eles vão para a pasta `compartilhado`.
- **PC → celular:** arraste arquivos para a página (ou coloque direto na pasta `compartilhado`) e toque em **Baixar** no celular.
- **Texto rápido:** para mandar links e recados de um aparelho para o outro.

## Pelo cabo USB
**Opção 1, Ancoragem USB** (mais simples, Android e iPhone): ligue o cabo e ative *Ancoragem USB / Hotspot pessoal via USB* no celular.
Na página do PC, clique em **↻ Atualizar redes**, escolha a rede nova e leia o QR.
⚠️ Com a ancoragem ligada, o PC pode usar a internet do celular. Se estiver usando dados móveis, fique de olho no consumo.

**Opção 2, ADB** (só Android, não usa dados):
1. Baixe o *SDK Platform-Tools* do Google e extraia a pasta `platform-tools` **ao lado do `server.js`**. Se o ADB já estiver no PATH, pule este passo.
2. No celular, ative **Opções do desenvolvedor → Depuração USB** e ligue o cabo.
3. Na página do PC, clique em **Ativar cabo (ADB)**, escolha **USB (ADB)** na lista e leia o QR.

## Dicas de velocidade
- Wi-Fi de **5 GHz** é bem mais rápido que 2,4 GHz. Também ajuda deixar o PC ligado no roteador por cabo.
- Mantenha a tela do celular ligada durante envios grandes.
- Downloads interrompidos podem ser retomados, porque o servidor suporta Range.

## Se o celular não abrir a página
- Confira se celular e PC estão na mesma rede (Wi-Fi de visitante costuma isolar os aparelhos).
- No Windows, a rede precisa estar como **Privada**. Em rede **Pública**, o firewall bloqueia o acesso.

## Segurança
O endereço tem um código de acesso (`?t=...`) salvo em `config.json`. Sem ele, ninguém da rede entra.
Para gerar um código novo, apague o `config.json` e reinicie.

## Configurações (opcional)
Variáveis de ambiente: `PORT` (padrão 8787), `PASTA` (outra pasta de destino) e `NAO_ABRIR=1` (não abrir o navegador sozinho).
Exemplo no .bat: `set PASTA=D:\Celular` antes de `node server.js`.
