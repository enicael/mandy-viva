const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const {
  STATES,
  DEFAULT_TEMP_LIMIT,
  WEATHER_INTERVAL_MS,
  DIRECT_PROVIDERS
} = require('./src/constants');
const { fetchWeather } = require('./src/weather');
const { buildSystemPrompt, respondChat, transcribeAudio, trimHistory, extractSticker } = require('./src/llm');
const { indexSkills, augmentPromptWithSkills } = require('./src/skills');
const { synthesizeSpeech } = require('./src/tts');
const { ensureFreeLLMAPI, installFreeLLMAPI } = require('./src/freellmapi');
const { buildHtml } = require('./src/webview');

const HISTORY_KEY = 'mandy.chatHistory';

let view = null;
let stateTimer = null;
let weatherTimer = null;

const variaveis = {
  estado: 'idle',
  temperatura: null,
  ensolarado: null,
  momento_quente: false
};

function getTempLimit() {
  const val = vscode.workspace.getConfiguration('mandy').get('temperaturaLimite');
  return typeof val === 'number' ? val : DEFAULT_TEMP_LIMIT;
}

function enviar() {
  if (view) {
    view.webview.postMessage({
      type: 'mandy-estado',
      ...variaveis,
      limite: getTempLimit()
    });
  }
}

function setEstado(estado, autoResetMs) {
  if (stateTimer) {
    clearTimeout(stateTimer);
    stateTimer = null;
  }
  variaveis.estado = estado;
  enviar();
  if (typeof autoResetMs === 'number' && autoResetMs > 0) {
    stateTimer = setTimeout(() => {
      stateTimer = null;
      variaveis.estado = 'idle';
      enviar();
    }, autoResetMs);
  }
}

async function atualizarClima() {
  try {
    const cidade = vscode.workspace.getConfiguration('mandy').get('cidadeClima') || 'São Paulo';
    const clima = await fetchWeather(cidade);
    if (clima) {
      variaveis.temperatura = clima.temperatura;
      variaveis.ensolarado = clima.ensolarado;
      enviar();
    }
  } catch (_) {
    // Sem clima, mantém o figurino atual.
  }
}

function activate(context) {
  let historico = trimHistory(context.globalState.get(HISTORY_KEY, []));
  const bundledDir = path.join(context.extensionPath, 'skills-bundle');
  const devRoot = path.join(context.extensionPath, '..');
  const catalogPath = fs.existsSync(path.join(bundledDir, 'skills-catalogo.md'))
    ? path.join(bundledDir, 'skills-catalogo.md')
    : path.join(devRoot, 'skills-catalogo.md');
  const skillsDir = fs.existsSync(path.join(bundledDir, 'skills'))
    ? path.join(bundledDir, 'skills')
    : path.join(devRoot, 'skills');
  const skillsIndex = indexSkills(skillsDir);

  const salvarHistorico = async novo => {
    historico = trimHistory(novo);
    await context.globalState.update(HISTORY_KEY, historico);
  };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('mandy.viva', {
      resolveWebviewView(webviewView) {
        view = webviewView;
        webviewView.onDidDispose(() => {
          if (view === webviewView) view = null;
        });

        webviewView.webview.options = {
          enableScripts: true,
          localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')]
        };
        webviewView.webview.html = buildHtml({
          webview: webviewView.webview,
          extUri: context.extensionUri,
          vscodeApi: vscode,
          temperaturaLimite: getTempLimit(),
          initialHistory: historico
        });

        webviewView.webview.onDidReceiveMessage(async msg => {
          if (!msg || !msg.type) return;

          if (msg.type === 'mandy-limpar') {
            await salvarHistorico([]);
            return;
          }

          if (msg.type === 'mandy-audio') {
            setEstado('working');
            try {
              const cfg = vscode.workspace.getConfiguration('mandy');
              const textoAudio = await transcribeAudio({
                cfg,
                secrets: context.secrets,
                base64: msg.base64,
                mime: msg.mime
              });
              const basePrompt = await buildSystemPrompt(vscode.workspace, vscode);
              const systemPrompt = augmentPromptWithSkills(basePrompt, textoAudio, { catalogPath, skillsIndex });
              const { reply, history } = await respondChat({
                cfg,
                secrets: context.secrets,
                history: historico,
                systemPrompt,
                text: textoAudio
              });
              const { text: cleanReply, sticker } = extractSticker(reply);
              if (history.length > 0 && history[history.length - 1].role === 'assistant') {
                history[history.length - 1] = { role: 'assistant', texto: cleanReply, figurinha: sticker };
              }
              await salvarHistorico(history);
              let ttsPayload = null;
              if (msg.falar !== false) {
                try {
                  ttsPayload = await synthesizeSpeech(cleanReply, { cfg, secrets: context.secrets });
                } catch (_) {}
              }
              webviewView.webview.postMessage({
                type: 'mandy-resposta',
                texto: '🎤 "' + textoAudio + '"\n\n' + cleanReply,
                figurinha: sticker,
                audioBase64: ttsPayload ? ttsPayload.base64 : null,
                audioMime: ttsPayload ? ttsPayload.mime : null,
                audioEngine: ttsPayload ? ttsPayload.engine : null,
                audioErro: ttsPayload && ttsPayload.errors ? ttsPayload.errors.join(' | ') : null,
                neuralHandled: Boolean(ttsPayload && ttsPayload.base64)
              });
              setEstado('milestone_level_up', 3000);
            } catch (e) {
              webviewView.webview.postMessage({
                type: 'mandy-resposta',
                texto: 'Não consegui ouvir seu áudio, piloto: ' + e.message
              });
              setEstado('idle');
            }
            return;
          }

          if (msg.type === 'mandy-chat') {
            setEstado('working');
            try {
              const cfg = vscode.workspace.getConfiguration('mandy');
              const basePrompt = await buildSystemPrompt(vscode.workspace, vscode);
              const systemPrompt = augmentPromptWithSkills(basePrompt, msg.texto, { catalogPath, skillsIndex });
              const { reply, history } = await respondChat({
                cfg,
                secrets: context.secrets,
                history: historico,
                systemPrompt,
                text: msg.texto
              });
              const { text: cleanReply, sticker } = extractSticker(reply);
              if (history.length > 0 && history[history.length - 1].role === 'assistant') {
                history[history.length - 1] = { role: 'assistant', texto: cleanReply, figurinha: sticker };
              }
              await salvarHistorico(history);
              let ttsPayload = null;
              if (msg.falar !== false) {
                try {
                  ttsPayload = await synthesizeSpeech(cleanReply, { cfg, secrets: context.secrets });
                } catch (_) {}
              }
              webviewView.webview.postMessage({
                type: 'mandy-resposta',
                texto: cleanReply,
                figurinha: sticker,
                audioBase64: ttsPayload ? ttsPayload.base64 : null,
                audioMime: ttsPayload ? ttsPayload.mime : null,
                audioEngine: ttsPayload ? ttsPayload.engine : null,
                audioErro: ttsPayload && ttsPayload.errors ? ttsPayload.errors.join(' | ') : null,
                neuralHandled: Boolean(ttsPayload && ttsPayload.base64)
              });
              setEstado('milestone_level_up', 3000);
            } catch (e) {
              webviewView.webview.postMessage({
                type: 'mandy-resposta',
                texto: 'Deu ruim aqui, piloto: ' + e.message
              });
              setEstado('idle');
            }
          }
        });

        setEstado('waking', 4000);
        atualizarClima();
      }
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(() => setEstado('making_something', 3000)),
    vscode.tasks.onDidStartTask(() => setEstado('working')),
    vscode.tasks.onDidEndTask(e => setEstado(e.execution ? 'milestone_level_up' : 'idle', e.execution ? 3000 : 0)),
    vscode.debug.onDidStartDebugSession(() => setEstado('working')),
    vscode.debug.onDidTerminateDebugSession(() => setEstado('idle')),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('mandy.cidadeClima')) atualizarClima();
      if (e.affectsConfiguration('mandy.temperaturaLimite')) enviar();
    }),
    vscode.commands.registerCommand('mandy.calor', () => {
      variaveis.temperatura = 31;
      variaveis.ensolarado = true;
      enviar();
    }),
    vscode.commands.registerCommand('mandy.fresco', () => {
      variaveis.temperatura = 22;
      variaveis.ensolarado = false;
      variaveis.momento_quente = false;
      enviar();
    }),
    vscode.commands.registerCommand('mandy.limparChat', async () => {
      await salvarHistorico([]);
      if (view) {
        view.webview.html = buildHtml({
          webview: view.webview,
          extUri: context.extensionUri,
          vscodeApi: vscode,
          temperaturaLimite: getTempLimit(),
          initialHistory: []
        });
        enviar();
      }
      vscode.window.showInformationMessage('Mandy: histórico do chat limpo.');
    }),
    vscode.commands.registerCommand('mandy.chave', async () => {
      const opcoes = ['gemini', 'openai', ...Object.keys(DIRECT_PROVIDERS)];
      const provedor = await vscode.window.showQuickPick(opcoes, { placeHolder: 'Provedor principal da chave (Google AI Studio = gemini)' });
      if (!provedor) return;
      const chave = await vscode.window.showInputBox({ prompt: 'Cole sua chave de API (' + provedor + ')', password: true, ignoreFocusOut: true });
      if (!chave) return;
      await context.secrets.store('mandy.apiKey', chave.trim());
      if (DIRECT_PROVIDERS[provedor]) {
        await context.secrets.store('mandy.chave.' + provedor, chave.trim());
      }
      await vscode.workspace.getConfiguration('mandy').update('provedor', provedor, vscode.ConfigurationTarget.Global);
      vscode.window.showInformationMessage('Mandy: chave (' + provedor + ') guardada no cofre ⭐ Agora fala comigo no chat da sidebar.');
    }),
    vscode.commands.registerCommand('mandy.chaveDireta', async () => {
      const nome = await vscode.window.showQuickPick(Object.keys(DIRECT_PROVIDERS), {
        placeHolder: 'Provedor direto (entra antes do FreeLLMAPI, menor latência)'
      });
      if (!nome) return;
      const chave = await vscode.window.showInputBox({
        prompt: 'Cole sua chave do ' + nome + ' (vazio = remover)',
        password: true,
        ignoreFocusOut: true
      });
      if (chave === undefined) return;
      if (chave.trim()) {
        await context.secrets.store('mandy.chave.' + nome, chave.trim());
        vscode.window.showInformationMessage('Mandy: chave do ' + nome + ' guardada ⭐ Ela entra na cadeia antes do FreeLLMAPI.');
      } else {
        await context.secrets.delete('mandy.chave.' + nome);
        vscode.window.showInformationMessage('Mandy: chave do ' + nome + ' removida.');
      }
    }),
    vscode.commands.registerCommand('mandy.chaveVoz', async () => {
      const motor = await vscode.window.showQuickPick(['elevenlabs', 'openai'], {
        placeHolder: 'Motor de voz expressiva (vazio = remover chave)'
      });
      if (!motor) return;
      const chave = await vscode.window.showInputBox({
        prompt: 'Cole sua chave de API para voz (' + motor + ') — vazio para remover',
        password: true,
        ignoreFocusOut: true
      });
      if (chave === undefined) return;
      if (chave.trim()) {
        await context.secrets.store('mandy.tts.' + motor, chave.trim());
        vscode.window.showInformationMessage('Mandy: voz ' + motor + ' ativada ⭐ Agora a Mandy fala com qualidade de estúdio!');
      } else {
        await context.secrets.delete('mandy.tts.' + motor);
        vscode.window.showInformationMessage('Mandy: chave de voz ' + motor + ' removida.');
      }
    }),
    vscode.commands.registerCommand('mandy.freellmapi.instalar', () => installFreeLLMAPI(vscode, context)),
    vscode.commands.registerCommand('mandy.estado', async () => {
      const s = await vscode.window.showQuickPick(STATES);
      if (s) setEstado(s);
    }),
    {
      dispose: () => {
        if (stateTimer) {
          clearTimeout(stateTimer);
          stateTimer = null;
        }
        if (weatherTimer) {
          clearInterval(weatherTimer);
          weatherTimer = null;
        }
      }
    }
  );

  weatherTimer = setInterval(atualizarClima, WEATHER_INTERVAL_MS);
  ensureFreeLLMAPI(vscode, vscode.workspace.getConfiguration('mandy'));
}

function deactivate() {
  if (stateTimer) {
    clearTimeout(stateTimer);
    stateTimer = null;
  }
  if (weatherTimer) {
    clearInterval(weatherTimer);
    weatherTimer = null;
  }
  view = null;
}

module.exports = { activate, deactivate };
