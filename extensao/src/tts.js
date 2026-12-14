const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

const DEFAULT_NEURAL_VOICE = 'pt-BR-ThalitaMultilingualNeural';
const DEFAULT_ELEVENLABS_VOICE = 'EXAVITQu4vr4xnSDxMaL'; // Sarah (multilingual expressive female)
const DEFAULT_OPENAI_TTS_VOICE = 'coral';
const DEFAULT_LOCAL_TTS_URL = 'http://localhost:8880/v1/audio/speech';
const DEFAULT_LOCAL_TTS_VOICE = 'pf_dora';
const TTS_TIMEOUT_MS = 20000;

function cleanTextForSpeech(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/\[figurinha:[a-z0-9-]+\]/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' bloco de código. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_~#>|]/g, ' ')
    .replace(/[⭐✨🎤🔊🗑️☀️🌤️⏹️➤🎉]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function synthesizeEdge(spoken, voice = DEFAULT_NEURAL_VOICE, rate = '+2%') {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice || DEFAULT_NEURAL_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(spoken, { rate });
    const chunks = [];

    await Promise.race([
      (async () => {
        for await (const chunk of audioStream) {
          chunks.push(chunk);
        }
      })(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Edge TTS timeout')), TTS_TIMEOUT_MS))
    ]);

    const buf = Buffer.concat(chunks);
    if (buf.length === 0) throw new Error('Edge TTS retornou áudio vazio');
    return {
      base64: buf.toString('base64'),
      mime: 'audio/mpeg',
      engine: 'Edge · ' + (voice || DEFAULT_NEURAL_VOICE).replace('pt-BR-', '').replace('Neural', '')
    };
  } finally {
    try {
      if (typeof tts.close === 'function') tts.close();
    } catch (_) {}
  }
}

async function synthesizeElevenLabs(spoken, apiKey, voiceId = DEFAULT_ELEVENLABS_VOICE, fetchImpl = fetch) {
  const res = await fetchImpl('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voiceId || DEFAULT_ELEVENLABS_VOICE), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'xi-api-key': apiKey,
      Accept: 'audio/mpeg'
    },
    body: JSON.stringify({
      text: spoken,
      model_id: 'eleven_flash_v2_5',
      voice_settings: { stability: 0.45, similarity_boost: 0.78, style: 0.35 }
    }),
    signal: AbortSignal.timeout(TTS_TIMEOUT_MS)
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error('ElevenLabs HTTP ' + res.status + (err ? ': ' + err.slice(0, 120) : ''));
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { base64: buf.toString('base64'), mime: 'audio/mpeg', engine: 'ElevenLabs' };
}

async function synthesizeOpenAITTS(spoken, apiKey, voice = DEFAULT_OPENAI_TTS_VOICE, url = 'https://api.openai.com/v1/audio/speech', model = 'gpt-4o-mini-tts', fetchImpl = fetch, label = 'OpenAI · ' + voice) {
  const body = {
    model,
    input: spoken,
    voice: voice || DEFAULT_OPENAI_TTS_VOICE,
    response_format: 'mp3'
  };
  if (model === 'gpt-4o-mini-tts') {
    body.instructions = 'Fale em português brasileiro natural, com tom caloroso, expressivo, jovem e amigável.';
  }
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (apiKey || 'local-tts')
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TTS_TIMEOUT_MS)
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(label + ' HTTP ' + res.status + (err ? ': ' + err.slice(0, 120) : ''));
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { base64: buf.toString('base64'), mime: 'audio/mpeg', engine: label };
}

async function synthesizeSpeech(text, optionsOrVoice = DEFAULT_NEURAL_VOICE) {
  const spoken = cleanTextForSpeech(text);
  if (!spoken) return null;

  if (typeof optionsOrVoice === 'string') {
    return synthesizeEdge(spoken, optionsOrVoice);
  }

  const { cfg, secrets, fetchImpl = fetch } = optionsOrVoice || {};
  const motor = (cfg && cfg.get('vozMotor')) || 'auto';
  const erros = [];

  const tryElevenLabs = async () => {
    const key = secrets ? await secrets.get('mandy.tts.elevenlabs') : null;
    if (!key) return null;
    const voiceId = (cfg && cfg.get('vozElevenLabsId')) || DEFAULT_ELEVENLABS_VOICE;
    return synthesizeElevenLabs(spoken, key, voiceId, fetchImpl);
  };

  const tryOpenAI = async () => {
    const ttsKey = secrets ? await secrets.get('mandy.tts.openai') : null;
    const mainKey = (cfg && cfg.get('provedor') === 'openai' && secrets) ? await secrets.get('mandy.apiKey') : null;
    const key = ttsKey || mainKey;
    if (!key) return null;
    const voice = (cfg && cfg.get('vozOpenAI')) || DEFAULT_OPENAI_TTS_VOICE;
    return synthesizeOpenAITTS(spoken, key, voice, 'https://api.openai.com/v1/audio/speech', 'gpt-4o-mini-tts', fetchImpl, 'OpenAI · ' + voice);
  };

  const tryLocal = async () => {
    const localUrl = (cfg && cfg.get('vozLocalUrl')) || DEFAULT_LOCAL_TTS_URL;
    if (!localUrl) return null;
    const localVoice = (cfg && cfg.get('vozLocalModelo')) || DEFAULT_LOCAL_TTS_VOICE;
    return synthesizeOpenAITTS(spoken, 'local', localVoice, localUrl, 'kokoro', fetchImpl, 'Local · ' + localVoice);
  };

  const tryEdge = async () => {
    const edgeVoice = (cfg && cfg.get('vozNeural')) || DEFAULT_NEURAL_VOICE;
    return synthesizeEdge(spoken, edgeVoice);
  };

  const pipeline = motor === 'elevenlabs' ? [tryElevenLabs, tryEdge]
    : motor === 'openai' ? [tryOpenAI, tryEdge]
    : motor === 'local' ? [tryLocal, tryEdge]
    : motor === 'edge' ? [tryEdge]
    : [tryElevenLabs, tryOpenAI, tryLocal, tryEdge];

  for (const step of pipeline) {
    try {
      const res = await step();
      if (res) return res;
    } catch (e) {
      erros.push(e.message);
    }
  }

  return { base64: null, mime: null, engine: null, errors: erros };
}

module.exports = {
  DEFAULT_NEURAL_VOICE,
  cleanTextForSpeech,
  synthesizeEdge,
  synthesizeElevenLabs,
  synthesizeOpenAITTS,
  synthesizeSpeech
};
