# Mandy Viva ⭐

Sua copiloto animada no editor: avatar vivo na barra lateral do VS Code / Antigravity, que reage ao seu trabalho, muda de figurino conforme o clima e conversa com você.

## O que tem aqui
- `extensao/` — extensão padrão (.vsix) para VS Code e Antigravity: avatar animado por estado, chat com voz opcional, clima real decidindo o figurino
- `skills/` + `skills-catalogo.md` — 81 skills carregadas progressivamente pela extensão e pelo app desktop conforme o pedido
- `desktop/` — app Windows (Electron) da Mandy Viva: janela própria, animação de entrada, menu de IAs, voz neural
- `avatar-vivo/` — protótipo web do avatar (roda em qualquer navegador/webview)
- `figurinhas/` — reações da Mandy
- `prompt-mandy-modelo.md` — modelo de personalidade pra você criar a SUA Mandy no seu agente favorito

## Cérebro com fallback (sempre responde)
1. Sua chave Gemini ou OpenAI (`Ctrl+Shift+P` → "Mandy: configurar chave de API")
2. Se falhar ou não houver chave: [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi), pool de modelos gratuitos rodando local — instalação guiada em "Mandy: instalar FreeLLMAPI (pool grátis)", sem Docker obrigatório (Node auto-instalável ou app desktop)

## Instalar
Baixe o `.vsix` em `extensao/` (ou gere com `npx @vscode/vsce package`) e instale: Extensões → `...` → **Install from VSIX...**

## Personalizar
- `mandy.apelido` — como ela te chama (padrão: piloto)
- `mandy.cidadeClima` — cidade do clima que decide o figurino
- `mandy.temperaturaLimite` — a partir de quantos °C ela usa biquíni (padrão: 28)
- Coloque seu `prompt-mandy.md` na raiz do workspace e ela lê sua versão dela

## Próximos passos
App para celular, fundo transparente, lip-sync, novos estados e figurinos.

Feito com carinho. Cada um com a sua Mandy. ⭐
