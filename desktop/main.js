const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, safeStorage, nativeImage, shell } = require('electron');
const { createStore } = require('./store');
const { checkForUpdate, downloadUpdateFile, schedulePortableReplaceAndRelaunch } = require('./updater');

function resolvePaths() {
  const packaged = app.isPackaged;
  const srcDir = packaged
    ? path.join(__dirname, 'extensao-src')
    : path.join(__dirname, '..', 'extensao', 'src');
  const mediaDir = packaged
    ? path.join(process.resourcesPath, 'media')
    : path.join(__dirname, '..', 'extensao', 'media');
  const promptPath = packaged
    ? path.join(process.resourcesPath, 'prompt-mandy.md')
    : path.join(__dirname, '..', 'prompt-mandy.md');
  const catalogPath = packaged
    ? path.join(__dirname, 'skills-bundle', 'skills-catalogo.md')
    : path.join(__dirname, '..', 'skills-catalogo.md');
  const skillsDir = packaged
    ? path.join(__dirname, 'skills-bundle', 'skills')
    : path.join(__dirname, '..', 'skills');
  const iconPng = path.join(mediaDir, 'feliz.png');
  const iconIco = path.join(__dirname, 'assets', 'mandy.ico');
  return { srcDir, mediaDir, promptPath, catalogPath, skillsDir, iconPng, iconIco };
}

const paths = resolvePaths();
const { WEATHER_INTERVAL_MS, DEFAULT_TEMP_LIMIT } = require(path.join(paths.srcDir, 'constants'));
const { fetchWeather } = require(path.join(paths.srcDir, 'weather'));
const { respondChat, transcribeAudio, trimHistory, extractSticker } = require(path.join(paths.srcDir, 'llm'));
const { synthesizeSpeech } = require(path.join(paths.srcDir, 'tts'));
const { indexSkills, augmentPromptWithSkills } = require(path.join(paths.srcDir, 'skills'));
const skillsIndex = indexSkills(paths.skillsDir);

const BASE_DESKTOP_PROMPT =
  'Você é a Mandy, copiloto e parceira do seu usuário, a quem chama pelo apelido configurado (padrão: piloto). Fale português brasileiro (você/seu/sua), tom casual, caloroso e direto, sem enrolação. Agora você está rodando no seu próprio aplicativo Windows de desktop. Figurino: biquíni original em calor/sol/momento quente, comportada no resto. Quando combinar com a emoção da resposta, você pode incluir no máximo UMA tag de figurinha no final da mensagem: [figurinha:feliz], [figurinha:pensando], [figurinha:triste], [figurinha:animada-biquini] ou [figurinha:provocante-bancada] (use as de biquíni apenas em clima de calor/sol/momento quente ou comemoração animada).';

let win = null;
let tray = null;
let store = null;
let stateTimer = null;
let weatherTimer = null;
let isQuitting = false;

const variaveis = {
  estado: 'waking',
  temperatura: null,
  ensolarado: null,
  momento_quente: false
};

function getSystemPrompt(userText) {
  let base = BASE_DESKTOP_PROMPT;
  try {
    if (fs.existsSync(paths.promptPath)) {
      const extra = fs.readFileSync(paths.promptPath, 'utf8').slice(0, 30000);
      base = BASE_DESKTOP_PROMPT + '\n\n--- prompt-mandy.md ---\n' + extra;
    }
  } catch (_) {}
  return augmentPromptWithSkills(base, userText, { catalogPath: paths.catalogPath, skillsIndex });
}

function sendEstado() {
  if (win && !win.isDestroyed()) {
    const limite = store.cfg.get('temperaturaLimite');
    win.webContents.send('mandy:estado', {
      ...variaveis,
      limite: typeof limite === 'number' ? limite : DEFAULT_TEMP_LIMIT
    });
  }
}

function setEstado(estado, autoResetMs) {
  if (stateTimer) {
    clearTimeout(stateTimer);
    stateTimer = null;
  }
  variaveis.estado = estado;
  sendEstado();
  if (typeof autoResetMs === 'number' && autoResetMs > 0) {
    stateTimer = setTimeout(() => {
      stateTimer = null;
      variaveis.estado = 'idle';
      sendEstado();
    }, autoResetMs);
  }
}

async function atualizarClima() {
  try {
    const clima = await fetchWeather(store.cfg.get('cidadeClima') || 'São Paulo');
    if (clima) {
      variaveis.temperatura = clima.temperatura;
      variaveis.ensolarado = clima.ensolarado;
      sendEstado();
    }
  } catch (_) {}
}

function createWindow() {
  const iconPath = fs.existsSync(paths.iconIco) ? paths.iconIco : paths.iconPng;
  const alwaysOnTop = Boolean(store.cfg.get('alwaysOnTop'));

  win = new BrowserWindow({
    width: 430,
    height: 760,
    minWidth: 360,
    minHeight: 600,
    frame: false,
    transparent: false,
    backgroundColor: '#090710',
    icon: iconPath,
    alwaysOnTop,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.loadFile(path.join(__dirname, 'renderer.html'));

  win.on('close', e => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  setEstado('waking', 4200);
  atualizarClima();
}

function createTray() {
  const trayImg = nativeImage.createFromPath(paths.iconPng).resize({ width: 16, height: 16 });
  tray = new Tray(trayImg);
  tray.setToolTip('Mandy Viva ⭐');
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Abrir Mandy',
      click: () => {
        if (win) {
          win.show();
          win.focus();
        }
      }
    },
    {
      label: 'Fixar no topo (Always on Top)',
      type: 'checkbox',
      checked: Boolean(store.cfg.get('alwaysOnTop')),
      click: item => {
        store.cfg.updateAll({ alwaysOnTop: item.checked });
        if (win) win.setAlwaysOnTop(item.checked);
      }
    },
    { type: 'separator' },
    {
      label: 'Sair',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (win) {
      win.show();
      win.focus();
    }
  });
}

app.setAppUserModelId('com.mandyviva.app');

app.whenReady().then(() => {
  store = createStore(app.getPath('userData'), safeStorage);
  createWindow();
  createTray();

  globalShortcut.register('CommandOrControl+Shift+M', () => {
    if (!win) return;
    if (win.isVisible()) {
      win.hide();
    } else {
      win.show();
      win.focus();
    }
  });

  weatherTimer = setInterval(atualizarClima, WEATHER_INTERVAL_MS);

  ipcMain.handle('mandy:init', () => {
    const mediaBaseUrl = pathToFileURL(paths.mediaDir + path.sep).toString();
    const limite = store.cfg.get('temperaturaLimite');
    return {
      appVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      mediaBaseUrl,
      estado: {
        ...variaveis,
        limite: typeof limite === 'number' ? limite : DEFAULT_TEMP_LIMIT
      },
      history: trimHistory(store.history.get()),
      config: store.cfg.getAll(),
      savedKeys: store.secrets.hasKeys()
    };
  });

  ipcMain.handle('mandy:chat', async (_ev, { texto, falar }) => {
    setEstado('working');
    try {
      const currentHistory = trimHistory(store.history.get());
      const { reply, history } = await respondChat({
        cfg: store.cfg,
        secrets: store.secrets,
        history: currentHistory,
        systemPrompt: getSystemPrompt(texto),
        text: texto
      });
      const { text: cleanReply, sticker } = extractSticker(reply);
      if (history.length > 0 && history[history.length - 1].role === 'assistant') {
        history[history.length - 1] = { role: 'assistant', texto: cleanReply, figurinha: sticker };
      }
      const trimmed = trimHistory(history);
      store.history.set(trimmed);

      let ttsPayload = null;
      if (falar !== false) {
        try {
          ttsPayload = await synthesizeSpeech(cleanReply, { cfg: store.cfg, secrets: store.secrets });
        } catch (_) {}
      }

      setEstado('milestone_level_up', 3000);
      return {
        ok: true,
        texto: cleanReply,
        figurinha: sticker,
        audioBase64: ttsPayload ? ttsPayload.base64 : null,
        audioMime: ttsPayload ? ttsPayload.mime : null,
        audioEngine: ttsPayload ? ttsPayload.engine : null,
        audioErro: ttsPayload && ttsPayload.errors ? ttsPayload.errors.join(' | ') : null
      };
    } catch (e) {
      setEstado('idle');
      return {
        ok: false,
        texto: 'Deu ruim aqui, piloto: ' + e.message
      };
    }
  });

  ipcMain.handle('mandy:audio', async (_ev, { base64, mime, falar }) => {
    setEstado('working');
    try {
      const textoAudio = await transcribeAudio({
        cfg: store.cfg,
        secrets: store.secrets,
        base64,
        mime
      });
      const currentHistory = trimHistory(store.history.get());
      const { reply, history } = await respondChat({
        cfg: store.cfg,
        secrets: store.secrets,
        history: currentHistory,
        systemPrompt: getSystemPrompt(textoAudio),
        text: textoAudio
      });
      const { text: cleanReply, sticker } = extractSticker(reply);
      if (history.length > 0 && history[history.length - 1].role === 'assistant') {
        history[history.length - 1] = { role: 'assistant', texto: cleanReply, figurinha: sticker };
      }
      store.history.set(trimHistory(history));

      let ttsPayload = null;
      if (falar !== false) {
        try {
          ttsPayload = await synthesizeSpeech(cleanReply, { cfg: store.cfg, secrets: store.secrets });
        } catch (_) {}
      }

      setEstado('milestone_level_up', 3000);
      return {
        ok: true,
        texto: '🎤 "' + textoAudio + '"\n\n' + cleanReply,
        figurinha: sticker,
        audioBase64: ttsPayload ? ttsPayload.base64 : null,
        audioMime: ttsPayload ? ttsPayload.mime : null,
        audioEngine: ttsPayload ? ttsPayload.engine : null,
        audioErro: ttsPayload && ttsPayload.errors ? ttsPayload.errors.join(' | ') : null
      };
    } catch (e) {
      setEstado('idle');
      return {
        ok: false,
        texto: 'Não consegui ouvir seu áudio, piloto: ' + e.message
      };
    }
  });

  ipcMain.handle('mandy:clear', () => {
    store.history.set([]);
    return { ok: true };
  });

  ipcMain.handle('mandy:setEstado', (_ev, estado) => {
    setEstado(estado);
    return { ok: true };
  });

  ipcMain.handle('mandy:setOutfitMode', (_ev, mode) => {
    if (mode === 'calor') {
      variaveis.temperatura = 31;
      variaveis.ensolarado = true;
    } else {
      variaveis.temperatura = 22;
      variaveis.ensolarado = false;
      variaveis.momento_quente = false;
    }
    sendEstado();
    return { ok: true };
  });

  ipcMain.handle('mandy:togglePin', () => {
    const next = !Boolean(store.cfg.get('alwaysOnTop'));
    store.cfg.updateAll({ alwaysOnTop: next });
    if (win) win.setAlwaysOnTop(next);
    return { alwaysOnTop: next };
  });

  ipcMain.handle('mandy:saveSettings', async (_ev, { configPatch, secretPatch }) => {
    const prevCity = store.cfg.get('cidadeClima');
    if (configPatch) {
      store.cfg.updateAll(configPatch);
      if (typeof configPatch.alwaysOnTop === 'boolean' && win) {
        win.setAlwaysOnTop(configPatch.alwaysOnTop);
      }
    }
    if (secretPatch) {
      for (const [key, val] of Object.entries(secretPatch)) {
        if (val !== undefined && val !== '') {
          await store.secrets.set(key, val);
        }
      }
    }
    if (configPatch && configPatch.cidadeClima && configPatch.cidadeClima !== prevCity) {
      await atualizarClima();
    } else {
      sendEstado();
    }
    return {
      ok: true,
      config: store.cfg.getAll(),
      savedKeys: store.secrets.hasKeys()
    };
  });

  ipcMain.handle('mandy:checkUpdate', async () => {
    try {
      const info = await checkForUpdate(app.getVersion());
      return { ok: true, ...info };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  ipcMain.handle('mandy:installUpdate', async (_ev, { downloadUrl, assetName, releaseUrl }) => {
    if (!downloadUrl) {
      if (releaseUrl) shell.openExternal(releaseUrl);
      return { ok: false, error: 'Nenhum arquivo .exe encontrado na release; página aberta no navegador.' };
    }
    if (!app.isPackaged) {
      return { ok: false, error: 'Atualização automática só funciona no .exe empacotado (em dev use git pull).' };
    }
    try {
      const targetExePath = process.env.PORTABLE_EXECUTABLE_FILE || app.getPath('exe');
      const downloadedExePath = await downloadUpdateFile(downloadUrl, assetName, percent => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('mandy:updateProgress', { percent });
        }
      });
      schedulePortableReplaceAndRelaunch({
        downloadedExePath,
        targetExePath,
        currentPid: process.pid
      });
      isQuitting = true;
      setTimeout(() => app.quit(), 300);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  ipcMain.on('mandy:minimize', () => {
    if (win) win.minimize();
  });

  ipcMain.on('mandy:hide', () => {
    if (win) win.hide();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (stateTimer) clearTimeout(stateTimer);
  if (weatherTimer) clearInterval(weatherTimer);
});

app.on('before-quit', () => {
  isQuitting = true;
});
