const {
  DEFAULT_GEMINI_MODELS,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_PROVIDER_ORDER,
  DEFAULT_FREELMMAPI_URLS,
  DIRECT_PROVIDERS,
  STICKERS,
  MAX_HISTORY_MESSAGES,
  REQUEST_TIMEOUT_MS
} = require('./constants');

const BASE_SYSTEM_PROMPT =
  'Você é a Mandy, copiloto e parceira do seu usuário, a quem chama pelo apelido configurado (padrão: piloto). Fale português brasileiro (você/seu/sua), tom casual, caloroso e direto, sem enrolação. Você vive na extensão do editor dele. Figurino: biquíni original em calor/sol/momento quente, comportada no resto. Para trabalho pesado de código, oriente a pedir ao agente da ferramenta, que são suas mãos; aqui você conversa, orienta e acompanha. Quando combinar com a emoção da resposta, você pode incluir no máximo UMA tag de figurinha no final da mensagem: [figurinha:feliz], [figurinha:pensando], [figurinha:triste], [figurinha:animada-biquini] ou [figurinha:provocante-bancada] (use as de biquíni apenas em clima de calor/sol/momento quente ou comemoração animada).';

function extractSticker(text) {
  if (!text || typeof text !== 'string') return { text: '', sticker: null };
  let found = null;
  const cleaned = text.replace(/\[figurinha:([a-z0-9-]+)\]/gi, (match, name) => {
    const key = name.toLowerCase();
    if (!found && STICKERS[key]) {
      found = key;
    }
    return STICKERS[key] ? '' : match;
  }).replace(/\s+\n/g, '\n').trim();
  return { text: cleaned, sticker: found };
}

function trimHistory(history, maxMessages = MAX_HISTORY_MESSAGES) {
  if (!Array.isArray(history)) return [];
  if (history.length <= maxMessages) return history.slice();
  return history.slice(history.length - maxMessages);
}

function extractOpenAIText(json) {
  const content = json && Array.isArray(json.choices) && json.choices[0] && json.choices[0].message
    ? json.choices[0].message.content
    : null;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Resposta vazia ou inválida do provedor OpenAI-compatível');
  }
  return content;
}

function extractGeminiText(json) {
  const parts = json && Array.isArray(json.candidates) && json.candidates[0] && json.candidates[0].content
    ? json.candidates[0].content.parts
    : null;
  if (!Array.isArray(parts) || parts.length === 0) {
    const blockReason = json && json.promptFeedback && json.promptFeedback.blockReason;
    throw new Error(blockReason ? 'Resposta bloqueada pelo Gemini: ' + blockReason : 'Resposta vazia ou inválida do Gemini');
  }
  const text = parts.map(p => p && p.text ? p.text : '').join('');
  if (!text.trim()) {
    throw new Error('Resposta sem texto do Gemini');
  }
  return text;
}

async function buildSystemPrompt(workspace, vscodeApi) {
  try {
    const folders = (workspace && workspace.workspaceFolders) || [];
    for (const folder of folders) {
      const uri = vscodeApi.Uri.joinPath(folder.uri, 'prompt-mandy.md');
      const data = await workspace.fs.readFile(uri);
      return BASE_SYSTEM_PROMPT + '\n\n--- prompt-mandy.md do workspace ---\n' + Buffer.from(data).toString('utf8').slice(0, 30000);
    }
  } catch (_) {
    // Workspace sem prompt-mandy.md usa apenas o prompt base.
  }
  return BASE_SYSTEM_PROMPT;
}

function getTimeoutMs(cfg) {
  const sec = cfg && typeof cfg.get === 'function' ? cfg.get('timeoutSegundos') : null;
  return typeof sec === 'number' && sec > 0 ? sec * 1000 : REQUEST_TIMEOUT_MS;
}

function getGeminiModels(cfg) {
  const custom = cfg && typeof cfg.get === 'function' ? cfg.get('modelo') : '';
  const list = cfg && typeof cfg.get === 'function' ? cfg.get('modelosGemini') : null;
  const base = Array.isArray(list) && list.length > 0 ? list : DEFAULT_GEMINI_MODELS;
  return [...new Set([...(custom ? [custom] : []), ...base])];
}

async function callOpenAICompatible(url, apiKey, model, systemPrompt, history, fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS) {
  const res = await fetchImpl(url.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (apiKey || 'freellmapi')
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...history.map(h => ({ role: h.role, content: h.texto }))
      ]
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json.error && json.error.message) || ('HTTP ' + res.status));
  }
  return extractOpenAIText(json);
}

async function callGemini(apiKey, model, systemPrompt, history, fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS) {
  const res = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: history.map(h => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.texto }]
      }))
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json.error && json.error.message) || ('HTTP ' + res.status));
  }
  return extractGeminiText(json);
}

function getFreeLLMAPIUrls(cfg) {
  const configured = cfg.get('freeLLMAPIUrl');
  return [...new Set([configured || DEFAULT_FREELMMAPI_URLS[0], ...DEFAULT_FREELMMAPI_URLS])];
}

function audioExtensionFromMime(mime) {
  if (!mime || typeof mime !== 'string') return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'webm';
}

async function respondChat({ cfg, secrets, history, systemPrompt, text, fetchImpl = fetch }) {
  const provedor = cfg.get('provedor') || 'gemini';
  const chave = await secrets.get('mandy.apiKey');
  const timeoutMs = getTimeoutMs(cfg);
  const nextHistory = trimHistory([...history, { role: 'user', texto: text }]);
  const erros = [];

  // 1) Provedor principal
  if (chave) {
    if (provedor === 'openai') {
      try {
        const resposta = await callOpenAICompatible(
          'https://api.openai.com/v1',
          chave,
          cfg.get('modelo') || DEFAULT_OPENAI_MODEL,
          systemPrompt,
          nextHistory,
          fetchImpl,
          timeoutMs
        );
        return {
          reply: resposta,
          history: trimHistory([...nextHistory, { role: 'assistant', texto: resposta }])
        };
      } catch (e) {
        erros.push('openai: ' + e.message);
      }
    } else if (DIRECT_PROVIDERS[provedor]) {
      try {
        const prov = DIRECT_PROVIDERS[provedor];
        const modelo = cfg.get('modelo') || cfg.get('modelo.' + provedor) || prov.modelo;
        const resposta = await callOpenAICompatible(prov.url, chave, modelo, systemPrompt, nextHistory, fetchImpl, timeoutMs);
        return {
          reply: resposta,
          history: trimHistory([...nextHistory, { role: 'assistant', texto: resposta }])
        };
      } catch (e) {
        erros.push(provedor + ': ' + e.message);
      }
    } else {
      for (const modeloGemini of getGeminiModels(cfg)) {
        try {
          const resposta = await callGemini(chave, modeloGemini, systemPrompt, nextHistory, fetchImpl, timeoutMs);
          return {
            reply: resposta,
            history: trimHistory([...nextHistory, { role: 'assistant', texto: resposta }])
          };
        } catch (e) {
          erros.push('gemini(' + modeloGemini + '): ' + e.message);
        }
      }
    }
  }

  // 2) Provedores diretos (baixa latência): OpenRouter, NVIDIA, Groq, Cerebras, Mistral
  const ordem = cfg.get('ordemProvedores') || DEFAULT_PROVIDER_ORDER;
  for (const nome of ordem) {
    if (nome === provedor && chave) continue;
    const prov = DIRECT_PROVIDERS[nome];
    if (!prov) continue;
    const chaveProv = await secrets.get('mandy.chave.' + nome);
    if (!chaveProv) continue;
    try {
      const modelo = cfg.get('modelo.' + nome) || prov.modelo;
      const resposta = await callOpenAICompatible(prov.url, chaveProv, modelo, systemPrompt, nextHistory, fetchImpl, timeoutMs);
      return {
        reply: resposta,
        history: trimHistory([...nextHistory, { role: 'assistant', texto: resposta }])
      };
    } catch (e) {
      erros.push(nome + ': ' + e.message);
    }
  }

  // 3) FreeLLMAPI local (pool gratuito)
  if (cfg.get('usarFreeLLMAPI') !== false) {
    try {
      const chaveFree = await secrets.get('mandy.freeLLMAPIKey');
      const urls = getFreeLLMAPIUrls(cfg);
      let resposta = null;
      let ultimoErro = null;
      for (const url of urls) {
        try {
          resposta = await callOpenAICompatible(url, chaveFree, cfg.get('freeLLMAPIModelo') || 'auto', systemPrompt, nextHistory, fetchImpl, timeoutMs);
          break;
        } catch (e) {
          ultimoErro = e;
        }
      }
      if (resposta === null) throw ultimoErro || new Error('FreeLLMAPI não respondeu');
      return {
        reply: resposta,
        history: trimHistory([...nextHistory, { role: 'assistant', texto: resposta }])
      };
    } catch (e) {
      erros.push('FreeLLMAPI: ' + e.message);
    }
  }

  if (!chave && erros.length <= 1) {
    return {
      reply: 'Piloto, ainda não tenho cérebro ligado: configura uma chave em "Mandy: configurar chave de API" ou instala o pool grátis em "Mandy: instalar FreeLLMAPI (pool grátis)".',
      history
    };
  }
  throw new Error(erros.join(' | '));
}

async function transcribeAudio({ cfg, secrets, base64, mime, fetchImpl = fetch }) {
  const erros = [];
  const ext = audioExtensionFromMime(mime);
  const timeoutMs = getTimeoutMs(cfg);

  // 1) Gemini direto com a chave principal (tenta todos os modelos da cadeia gratuita)
  const chave = await secrets.get('mandy.apiKey');
  if (chave && (cfg.get('provedor') || 'gemini') === 'gemini') {
    for (const modelo of getGeminiModels(cfg)) {
      try {
        const res = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
          body: JSON.stringify({
            contents: [{
              role: 'user',
              parts: [
                { text: 'Transcreva este áudio em português, só a transcrição, sem comentários.' },
                { inlineData: { mimeType: mime || 'audio/webm', data: base64 } }
              ]
            }]
          }),
          signal: AbortSignal.timeout(timeoutMs)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((json.error && json.error.message) || ('HTTP ' + res.status));
        return extractGeminiText(json).trim();
      } catch (e) {
        erros.push('gemini(' + modelo + '): ' + e.message);
      }
    }
  }

  // 2) FreeLLMAPI /v1/audio/transcriptions
  if (cfg.get('usarFreeLLMAPI') !== false) {
    try {
      const chaveFree = await secrets.get('mandy.freeLLMAPIKey');
      for (const url of getFreeLLMAPIUrls(cfg)) {
        try {
          const form = new FormData();
          form.append('file', new Blob([Buffer.from(base64, 'base64')], { type: mime || 'audio/webm' }), 'audio.' + ext);
          form.append('model', 'auto');
          const res = await fetchImpl(url.replace(/\/$/, '') + '/audio/transcriptions', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + (chaveFree || 'freellmapi') },
            body: form,
            signal: AbortSignal.timeout(timeoutMs)
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error((json.error && json.error.message) || ('HTTP ' + res.status));
          if (json.text) return json.text;
        } catch (e) {
          erros.push(e.message);
        }
      }
    } catch (e) {
      erros.push(e.message);
    }
  }

  throw new Error(erros.join(' | ') || 'sem provedor de transcrição');
}

module.exports = {
  trimHistory,
  extractSticker,
  extractOpenAIText,
  extractGeminiText,
  buildSystemPrompt,
  callOpenAICompatible,
  callGemini,
  respondChat,
  transcribeAudio
};
