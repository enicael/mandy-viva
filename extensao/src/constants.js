const STATES = [
  'idle',
  'working',
  'making_something',
  'milestone_level_up',
  'waking',
  'connecting',
  'waiting_for_subagents'
];

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash'
];
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const DEFAULT_TEMP_LIMIT = 28;
const MAX_HISTORY_MESSAGES = 20;
const REQUEST_TIMEOUT_MS = 90000;
const WEATHER_TIMEOUT_MS = 10000;
const WEATHER_INTERVAL_MS = 30 * 60 * 1000;

const DIRECT_PROVIDERS = {
  openrouter: { url: 'https://openrouter.ai/api/v1', modelo: 'openai/gpt-oss-120b:free' },
  nvidia: { url: 'https://integrate.api.nvidia.com/v1', modelo: 'meta/llama-3.3-70b-instruct' },
  groq: { url: 'https://api.groq.com/openai/v1', modelo: 'llama-3.3-70b-versatile' },
  cerebras: { url: 'https://api.cerebras.ai/v1', modelo: 'llama-3.3-70b' },
  mistral: { url: 'https://api.mistral.ai/v1', modelo: 'mistral-small-latest' }
};

const DEFAULT_PROVIDER_ORDER = ['openrouter', 'nvidia', 'groq', 'cerebras', 'mistral'];
const DEFAULT_FREELMMAPI_URLS = [
  'http://localhost:3001/v1',
  'http://localhost:31415/v1',
  'http://127.0.0.1:3001/v1'
];

const STICKERS = {
  feliz: 'feliz.png',
  pensando: 'pensando.png',
  triste: 'triste.png',
  'animada-biquini': 'animada-biquini.png',
  'provocante-bancada': 'provocante-bancada.png'
};

module.exports = {
  STATES,
  STICKERS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_MODELS,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_TEMP_LIMIT,
  MAX_HISTORY_MESSAGES,
  REQUEST_TIMEOUT_MS,
  WEATHER_TIMEOUT_MS,
  WEATHER_INTERVAL_MS,
  DIRECT_PROVIDERS,
  DEFAULT_PROVIDER_ORDER,
  DEFAULT_FREELMMAPI_URLS
};
