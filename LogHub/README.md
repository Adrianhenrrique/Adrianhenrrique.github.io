# LogHub

Central de quatro ferramentas: CargoQuery, Separador de números, Importar Caixas e Transferência Rápida.

Disponível em https://adrianhenrrique.github.io/LogHub/ após publicação do GitHub Pages.

Os arquivos e planilhas são processados localmente no navegador. Nenhum dado operacional deve ser enviado ao repositório.

A Transferência Rápida conecta dois aparelhos por WebRTC (biblioteca PeerJS em `assets/peerjs.min.js`). O serviço público do PeerJS só faz o pareamento; o conteúdo vai direto entre os aparelhos, sem servidor TURN. A pasta `ferramentas/transferencia-rapida/servidor-local/` tem uma versão alternativa em Node.js para rodar no PC (inclui modo cabo via ADB).

Alterações futuras na pasta LogHub são publicadas automaticamente se o GitHub Pages estiver ativado para a branch main na pasta raiz (/).
