const fs = require('fs');
const os = require('os');
const path = require('path');
const { DEFAULT_FREELMMAPI_URLS } = require('./constants');

async function ensureFreeLLMAPI(vscodeApi, cfg) {
  if (cfg.get('usarFreeLLMAPI') === false || cfg.get('freeLLMAPIAutoIniciar') === false) return;

  const configured = cfg.get('freeLLMAPIUrl');
  const urls = [...new Set([configured || DEFAULT_FREELMMAPI_URLS[0], ...DEFAULT_FREELMMAPI_URLS])];
  for (const url of urls) {
    try {
      const r = await fetch(url.replace(/\/$/, '') + '/models', { signal: AbortSignal.timeout(1500) });
      if (r.ok || r.status === 401) return;
    } catch (_) {
      // Continua tentando outras portas locais.
    }
  }

  const pasta = path.join(os.homedir(), 'freellmapi');
  if (!fs.existsSync(path.join(pasta, 'package.json'))) return;

  const existingTerminal = vscodeApi.window.terminals.find(t => t.name === 'Mandy · FreeLLMAPI');
  if (existingTerminal) return;

  const terminal = vscodeApi.window.createTerminal({ name: 'Mandy · FreeLLMAPI', cwd: pasta });
  terminal.sendText('npm run dev');
  vscodeApi.window.showInformationMessage('Mandy: liguei o FreeLLMAPI pra você ⭐ (pool grátis em localhost:3001)');
}

async function installFreeLLMAPI(vscodeApi, context) {
  const escolha = await vscodeApi.window.showQuickPick([
    { label: 'Node.js (sem Docker)', detail: 'Instala o Node se faltar, clona o FreeLLMAPI e sobe em http://localhost:3001' },
    { label: 'App desktop', detail: 'Windows: Microsoft Store; macOS/Windows: instalador nos Releases do GitHub' },
    { label: 'Docker (opcional)', detail: 'Só se você já usa Docker — executa script oficial de freellmapi.co' },
    { label: 'Abrir dashboard local', detail: 'http://localhost:3001 — adicionar chaves grátis e pegar a chave unificada' },
    { label: 'Configurar chave unificada', detail: 'Colar a chave freellmapi-... do dashboard' }
  ], { placeHolder: 'FreeLLMAPI — pool de modelos gratuitos' });
  if (!escolha) return;

  if (escolha.label.startsWith('Node')) {
    const terminal = vscodeApi.window.createTerminal('Mandy · FreeLLMAPI');
    terminal.show();
    if (process.platform === 'win32') {
      terminal.sendText('if (-not (Get-Command node -ErrorAction SilentlyContinue)) { winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements; $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User") }; if (-not (Test-Path "$HOME\\freellmapi")) { git clone https://github.com/tashfeenahmed/freellmapi "$HOME\\freellmapi" }; cd "$HOME\\freellmapi"; npm install; npm run dev');
    } else if (process.platform === 'darwin') {
      terminal.sendText('command -v node >/dev/null || brew install node; [ -d "$HOME/freellmapi" ] || git clone https://github.com/tashfeenahmed/freellmapi "$HOME/freellmapi"; cd "$HOME/freellmapi" && npm install && npm run dev');
    } else {
      terminal.sendText('command -v node >/dev/null || (curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs); [ -d "$HOME/freellmapi" ] || git clone https://github.com/tashfeenahmed/freellmapi "$HOME/freellmapi"; cd "$HOME/freellmapi" && npm install && npm run dev');
    }
    vscodeApi.window.showInformationMessage('Mandy: preparando o FreeLLMAPI com Node (sem Docker). Quando subir, abre http://localhost:3001, adiciona suas chaves grátis e cola a chave unificada pelo mesmo comando.');
  } else if (escolha.label.startsWith('App desktop')) {
    vscodeApi.env.openExternal(vscodeApi.Uri.parse('https://github.com/tashfeenahmed/freellmapi/releases'));
  } else if (escolha.label.startsWith('Docker')) {
    const scriptUrl = process.platform === 'win32'
      ? 'https://freellmapi.co/install.ps1'
      : 'https://freellmapi.co/install.sh';
    const confirmacao = await vscodeApi.window.showWarningMessage(
      `Isso vai baixar e executar o script remoto (${scriptUrl}) no terminal. Deseja continuar?`,
      { modal: true },
      'Executar no terminal'
    );
    if (confirmacao !== 'Executar no terminal') return;

    const terminal = vscodeApi.window.createTerminal('Mandy · FreeLLMAPI');
    terminal.show();
    terminal.sendText(process.platform === 'win32'
      ? `irm ${scriptUrl} | iex`
      : `curl -fsSL ${scriptUrl} | bash`);
    vscodeApi.window.showInformationMessage('Mandy: instalando o FreeLLMAPI no terminal. Quando subir, abre http://localhost:3001, adiciona suas chaves grátis (Groq, Cerebras, OpenRouter, Gemini) e cola a chave unificada em "Mandy: instalar FreeLLMAPI".');
  } else if (escolha.label.startsWith('Abrir')) {
    const url = vscodeApi.workspace.getConfiguration('mandy').get('freeLLMAPIUrl') || 'http://localhost:3001/v1';
    vscodeApi.env.openExternal(vscodeApi.Uri.parse(url.replace(/\/v1\/?$/, '')));
  } else {
    const chave = await vscodeApi.window.showInputBox({
      prompt: 'Cole a chave unificada do FreeLLMAPI (freellmapi-...)',
      password: true,
      ignoreFocusOut: true
    });
    if (chave) {
      await context.secrets.store('mandy.freeLLMAPIKey', chave.trim());
      vscodeApi.window.showInformationMessage('Mandy: pool grátis ligado ⭐ Se o modelo principal falhar, eu pulo pro FreeLLMAPI sozinha.');
    }
  }
}

module.exports = { ensureFreeLLMAPI, installFreeLLMAPI };
