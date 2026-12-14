const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const { isHotWeather } = require('../src/outfit');
const { trimHistory, extractSticker, extractOpenAIText, extractGeminiText, respondChat } = require('../src/llm');
const { buildHtml } = require('../src/webview');
const { DEFAULT_GEMINI_MODELS } = require('../src/constants');
const { cleanTextForSpeech, synthesizeSpeech } = require('../src/tts');
const { indexSkills, findRelevantSkills, augmentPromptWithSkills } = require('../src/skills');

test('isHotWeather respects 0°C limit and weather flags', () => {
  assert.equal(isHotWeather({ temperatura: 0, ensolarado: false, momento_quente: false }, 0), true);
  assert.equal(isHotWeather({ temperatura: 27, ensolarado: false, momento_quente: false }, 28), false);
  assert.equal(isHotWeather({ temperatura: 28, ensolarado: false, momento_quente: false }, 28), true);
  assert.equal(isHotWeather({ temperatura: 18, ensolarado: true, momento_quente: false }, 28), true);
  assert.equal(isHotWeather({ temperatura: 18, ensolarado: false, momento_quente: true }, 28), true);
});

test('trimHistory keeps only the most recent N messages', () => {
  const input = Array.from({ length: 30 }, (_, i) => ({ role: 'user', texto: 'msg-' + i }));
  const trimmed = trimHistory(input, 20);
  assert.equal(trimmed.length, 20);
  assert.equal(trimmed[0].texto, 'msg-10');
  assert.equal(trimmed[19].texto, 'msg-29');
});

test('extractOpenAIText and extractGeminiText guard against empty/blocked responses', () => {
  assert.equal(extractOpenAIText({ choices: [{ message: { content: 'oi' } }] }), 'oi');
  assert.throws(() => extractOpenAIText({ choices: [] }), /vazia ou inválida/);

  assert.equal(extractGeminiText({ candidates: [{ content: { parts: [{ text: 'olá' }] } }] }), 'olá');
  assert.throws(() => extractGeminiText({ promptFeedback: { blockReason: 'SAFETY' } }), /SAFETY/);
});

test('buildHtml includes CSP, nonce, and preserves temperaturaLimite = 0', () => {
  const html = buildHtml({
    webview: {
      cspSource: 'vscode-webview://123',
      asWebviewUri: uri => uri
    },
    extUri: 'ext',
    vscodeApi: { Uri: { joinPath: (base, ...parts) => [base, ...parts].join('/') } },
    temperaturaLimite: 0,
    initialHistory: [{ role: 'user', texto: 'oi' }]
  });
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src 'nonce-/);
  assert.match(html, /let LIMITE = 0;/);
  assert.match(html, /"texto":"oi"/);
});

test('respondChat tries all Gemini models in order before falling back to direct providers', async () => {
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(url);
    if (url.includes('generativelanguage.googleapis.com')) {
      return { ok: false, status: 500, json: async () => ({ error: { message: 'boom' } }) };
    }
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'resposta fallback' } }] }) };
  };

  const cfgMap = { provedor: 'gemini', ordemProvedores: ['openrouter', 'nvidia', 'groq'], usarFreeLLMAPI: false };
  const secretMap = { 'mandy.apiKey': 'gem-key', 'mandy.chave.nvidia': 'nv-key', 'mandy.chave.groq': 'groq-key' };

  const result = await respondChat({
    cfg: { get: k => cfgMap[k] },
    secrets: { get: async k => secretMap[k] },
    history: [],
    systemPrompt: 'sys',
    text: 'olá',
    fetchImpl: mockFetch
  });

  assert.equal(result.reply, 'resposta fallback');
  assert.equal(result.history.length, 2);
  assert.equal(calls.length, DEFAULT_GEMINI_MODELS.length + 1);
  DEFAULT_GEMINI_MODELS.forEach((m, idx) => {
    assert.ok(calls[idx].includes(m), `expected call ${idx} to try ${m}`);
  });
  assert.ok(calls[DEFAULT_GEMINI_MODELS.length].includes('integrate.api.nvidia.com'));
});

test('cleanTextForSpeech strips markdown, links and emojis cleanly', () => {
  const cleaned = cleanTextForSpeech('**Oi, piloto** ⭐ veja [aqui](https://example.com) e `npm test`');
  assert.equal(cleaned, 'Oi, piloto veja aqui e npm test');
});

test('synthesizeSpeech uses ElevenLabs when key is configured and falls back to local TTS', async () => {
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(url);
    if (url.includes('api.elevenlabs.io')) {
      return { ok: false, status: 401, text: async () => 'unauthorized' };
    }
    return { ok: true, status: 200, arrayBuffer: async () => Uint8Array.from([1, 2, 3]).buffer };
  };

  const res = await synthesizeSpeech('Oi piloto', {
    cfg: { get: k => (k === 'vozLocalUrl' ? 'http://localhost:8880/v1/audio/speech' : undefined) },
    secrets: { get: async k => (k === 'mandy.tts.elevenlabs' ? 'el-key' : null) },
    fetchImpl: mockFetch
  });

  assert.equal(res.engine, 'Local · pf_dora');
  assert.equal(res.mime, 'audio/mpeg');
  assert.ok(calls[0].includes('api.elevenlabs.io'));
  assert.ok(calls[1].includes('localhost:8880'));
});

test('extractSticker extracts valid sticker tags and strips them from reply text', () => {
  const res = extractSticker('Fechado, piloto! [figurinha:animada-biquini]');
  assert.equal(res.text, 'Fechado, piloto!');
  assert.equal(res.sticker, 'animada-biquini');

  const invalid = extractSticker('Oi [figurinha:nao-existe]');
  assert.equal(invalid.text, 'Oi [figurinha:nao-existe]');
  assert.equal(invalid.sticker, null);
});

test('skills loader indexes 81 skills and injects only relevant skills per query', () => {
  const skillsDir = path.join(__dirname, '..', '..', 'skills');
  const catalogPath = path.join(__dirname, '..', '..', 'skills-catalogo.md');
  const idx = indexSkills(skillsDir);
  assert.ok(idx.length >= 81, `expected >= 81 skills, got ${idx.length}`);

  const matched = findRelevantSkills('quero fazer um diagrama com archify', idx);
  assert.ok(matched.some(s => s.name === 'archify'));

  const augmented = augmentPromptWithSkills('BASE', 'calcule unit economics com founder-cfo', {
    catalogPath,
    skillsIndex: idx
  });
  assert.ok(augmented.includes('Catálogo de Skills disponíveis'));
  assert.ok(augmented.includes('[Skill: founder-cfo]'));
});
