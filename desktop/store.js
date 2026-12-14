const fs = require('fs');
const path = require('path');

function createStore(userDataDir, safeStorage) {
  const filePath = path.join(userDataDir, 'mandy-desktop-store.json');

  const defaultConfig = {
    cidadeClima: 'São Paulo',
    temperaturaLimite: 28,
    provedor: 'gemini',
    modelo: '',
    modelosGemini: [
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash'
    ],
    timeoutSegundos: 90,
    usarFreeLLMAPI: true,
    freeLLMAPIUrl: 'http://localhost:3001/v1',
    freeLLMAPIModelo: 'auto',
    ordemProvedores: ['openrouter', 'nvidia', 'groq', 'cerebras', 'mistral'],
    'modelo.openrouter': 'openai/gpt-oss-120b:free',
    'modelo.nvidia': 'meta/llama-3.3-70b-instruct',
    'modelo.groq': 'llama-3.3-70b-versatile',
    'modelo.cerebras': 'llama-3.3-70b',
    'modelo.mistral': 'mistral-small-latest',
    vozMotor: 'auto',
    vozNeural: 'pt-BR-ThalitaMultilingualNeural',
    vozElevenLabsId: 'EXAVITQu4vr4xnSDxMaL',
    vozOpenAI: 'coral',
    vozLocalUrl: 'http://localhost:8880/v1/audio/speech',
    vozLocalModelo: 'pf_dora',
    alwaysOnTop: false
  };

  let data = { config: { ...defaultConfig }, secrets: {}, history: [] };

  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      data = {
        config: { ...defaultConfig, ...(parsed.config || {}) },
        secrets: parsed.secrets || {},
        history: Array.isArray(parsed.history) ? parsed.history : []
      };
    }
  } catch (_) {}

  function save() {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  function encryptValue(val) {
    if (!val) return '';
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return 'enc:' + safeStorage.encryptString(val).toString('base64');
    }
    return 'raw:' + Buffer.from(val, 'utf8').toString('base64');
  }

  function decryptValue(stored) {
    if (!stored || typeof stored !== 'string') return null;
    if (stored.startsWith('enc:') && safeStorage && safeStorage.isEncryptionAvailable()) {
      try {
        return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
      } catch (_) {
        return null;
      }
    }
    if (stored.startsWith('raw:')) {
      return Buffer.from(stored.slice(4), 'base64').toString('utf8');
    }
    return stored;
  }

  return {
    cfg: {
      get: key => data.config[key],
      getAll: () => ({ ...data.config }),
      updateAll: patch => {
        data.config = { ...data.config, ...patch };
        save();
        return data.config;
      }
    },
    secrets: {
      get: async key => decryptValue(data.secrets[key]),
      set: async (key, val) => {
        if (val && val.trim()) {
          data.secrets[key] = encryptValue(val.trim());
        } else {
          delete data.secrets[key];
        }
        save();
      },
      hasKeys: () => {
        const out = {};
        for (const k of Object.keys(data.secrets)) {
          out[k] = Boolean(data.secrets[k]);
        }
        return out;
      }
    },
    history: {
      get: () => data.history.slice(),
      set: next => {
        data.history = Array.isArray(next) ? next : [];
        save();
      }
    }
  };
}

module.exports = { createStore };
