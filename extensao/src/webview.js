const crypto = require('crypto');
const { DEFAULT_TEMP_LIMIT } = require('./constants');

function buildHtml({ webview, extUri, vscodeApi, temperaturaLimite, initialHistory = [] }) {
  const uri = f => webview.asWebviewUri(vscodeApi.Uri.joinPath(extUri, 'media', f)).toString();
  const limite = typeof temperaturaLimite === 'number' ? temperaturaLimite : DEFAULT_TEMP_LIMIT;
  const nonce = crypto.randomBytes(16).toString('base64');
  const cspSource = webview.cspSource;
  const serializedHistory = JSON.stringify(initialHistory).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; media-src ${cspSource} blob: data:; img-src ${cspSource}; script-src 'nonce-${nonce}';">
<style>
  :root {
    --accent: #ff4db8;
    --accent-2: #a855f7;
    --warm: #ff8a4c;
    --bg-top: #130e24;
    --bg-bot: #090710;
    --card: rgba(31, 24, 52, 0.85);
    --border: rgba(255, 77, 184, 0.22);
    --text: #f7f4ff;
    --muted: rgba(235, 226, 255, 0.68);
  }
  * { box-sizing: border-box; }
  html, body {
    height: 100%;
    margin: 0;
    padding: 0;
    overflow: hidden;
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    background:
      radial-gradient(circle at 50% -10%, rgba(255, 77, 184, 0.22), transparent 55%),
      radial-gradient(circle at 85% 15%, rgba(168, 85, 247, 0.14), transparent 45%),
      linear-gradient(180deg, var(--bg-top) 0%, var(--bg-bot) 100%);
    transition: background 0.4s ease;
  }
  body.calor {
    --accent: #ff6b9d;
    --accent-2: #ff9a44;
    background:
      radial-gradient(circle at 50% -10%, rgba(255, 138, 76, 0.24), transparent 55%),
      radial-gradient(circle at 85% 15%, rgba(255, 77, 184, 0.18), transparent 45%),
      linear-gradient(180deg, #1b0f22 0%, #090710 100%);
  }
  .app {
    height: 100vh;
    display: flex;
    flex-direction: column;
    padding: 12px 12px 10px;
    gap: 10px;
  }
  .hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .palco-wrap {
    position: relative;
    width: min(196px, 60vw);
    aspect-ratio: 1;
    padding: 3px;
    border-radius: 50%;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    box-shadow: 0 0 28px rgba(255, 77, 184, 0.42), 0 8px 24px rgba(0, 0, 0, 0.45);
  }
  .palco {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    overflow: hidden;
    background: #161124;
  }
  video, img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 12px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid var(--border);
    backdrop-filter: blur(8px);
    font-size: 11.5px;
    color: var(--muted);
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 8px #34d399;
    flex-shrink: 0;
  }
  .dot.working {
    background: var(--accent);
    box-shadow: 0 0 10px var(--accent);
    animation: pulse 1s infinite ease-in-out;
  }
  .dot.celebrando {
    background: #fbbf24;
    box-shadow: 0 0 10px #fbbf24;
  }
  @keyframes pulse {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.35); opacity: 0.6; }
  }
  #chat {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 4px 2px;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 77, 184, 0.35) transparent;
  }
  #chat::-webkit-scrollbar { width: 5px; }
  #chat::-webkit-scrollbar-thumb { background: rgba(255, 77, 184, 0.35); border-radius: 999px; }
  .msg-wrap {
    display: flex;
    flex-direction: column;
    gap: 3px;
    max-width: 90%;
    animation: msgIn 0.2s ease-out;
  }
  .msg-wrap.eu { align-self: flex-end; align-items: flex-end; }
  .msg-wrap.ela { align-self: flex-start; align-items: flex-start; }
  @keyframes msgIn {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .sender {
    font-size: 10px;
    letter-spacing: 0.03em;
    color: var(--muted);
    padding: 0 6px;
  }
  .msg {
    padding: 9px 12px;
    border-radius: 16px;
    font-size: 13px;
    line-height: 1.45;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .msg-wrap.eu .msg {
    background: linear-gradient(135deg, var(--accent), #d63384);
    color: #fff;
    border-bottom-right-radius: 4px;
    box-shadow: 0 4px 14px rgba(255, 77, 184, 0.28);
  }
  .msg-wrap.ela .msg {
    background: var(--card);
    border: 1px solid var(--border);
    border-bottom-left-radius: 4px;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
  }
  .msg-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 4px 0;
  }
  .play-btn {
    background: rgba(255, 77, 184, 0.16);
    border: 1px solid var(--border);
    color: var(--text);
    border-radius: 999px;
    padding: 2px 8px;
    font-size: 10.5px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .play-btn:hover {
    background: rgba(255, 77, 184, 0.32);
    border-color: var(--accent);
  }
  .figurinha {
    width: 116px;
    height: 116px;
    object-fit: cover;
    border-radius: 14px;
    margin-top: 4px;
    border: 1px solid var(--border);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.35);
    animation: msgIn 0.25s ease-out;
  }
  .typing {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 2px;
  }
  .typing span {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
    animation: bounce 1.1s infinite ease-in-out;
  }
  .typing span:nth-child(2) { animation-delay: 0.15s; }
  .typing span:nth-child(3) { animation-delay: 0.3s; }
  @keyframes bounce {
    0%, 80%, 100% { transform: translateY(0); opacity: 0.45; }
    40% { transform: translateY(-4px); opacity: 1; }
  }
  .composer {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding-top: 6px;
    border-top: 1px solid rgba(255, 255, 255, 0.07);
  }
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .tool-group {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .chip-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: rgba(255, 255, 255, 0.06);
    color: var(--muted);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 11px;
    cursor: pointer;
    transition: all 0.18s ease;
  }
  .chip-btn:hover {
    background: rgba(255, 77, 184, 0.16);
    border-color: var(--accent);
    color: #fff;
  }
  .chip-btn.active {
    background: rgba(255, 77, 184, 0.22);
    border-color: var(--accent);
    color: #fff;
    box-shadow: 0 0 12px rgba(255, 77, 184, 0.25);
  }
  .chip-btn.recording {
    background: rgba(239, 68, 68, 0.25);
    border-color: #ef4444;
    color: #fecaca;
    animation: pulse 1s infinite ease-in-out;
  }
  .input-row {
    display: flex;
    align-items: center;
    gap: 6px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 4px 4px 4px 12px;
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
  }
  .input-row:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px rgba(255, 77, 184, 0.2);
  }
  #texto {
    flex: 1;
    min-width: 0;
    background: transparent;
    color: var(--text);
    border: 0;
    outline: none;
    font-size: 13px;
    padding: 5px 0;
  }
  #texto::placeholder { color: rgba(235, 226, 255, 0.42); }
  #enviar {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    border: 0;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #fff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
    box-shadow: 0 2px 10px rgba(255, 77, 184, 0.4);
    transition: transform 0.15s ease, opacity 0.15s ease;
  }
  #enviar:hover { transform: scale(1.06); }
  #enviar:active { transform: scale(0.95); }
</style>
</head>
<body>
<div class="app">
  <div class="hero">
    <div class="palco-wrap">
      <div class="palco">
        <video id="v" autoplay muted loop playsinline></video>
        <img id="f" style="display:none" alt="Mandy">
      </div>
    </div>
    <div class="status-pill">
      <span id="dot" class="dot"></span>
      <span id="rotulo">Mandy · De boa</span>
    </div>
  </div>

  <div id="chat"></div>

  <div class="composer">
    <div class="toolbar">
      <div class="tool-group">
        <button id="voz" class="chip-btn active" title="Ativar ou silenciar a voz da Mandy">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
          <span id="voz-label">Voz Neural</span>
        </button>
        <button id="mic" class="chip-btn" title="Gravar mensagem de áudio">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
          <span id="mic-label">Áudio</span>
        </button>
      </div>
      <button id="limpar" class="chip-btn" title="Limpar conversa">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
        <span>Limpar</span>
      </button>
    </div>
    <div class="input-row">
      <input id="texto" placeholder="Fala comigo, piloto...">
      <button id="enviar" title="Enviar mensagem">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
      </button>
    </div>
  </div>
</div>

<script nonce="${nonce}">
let LIMITE = ${limite};
const ESTADOS = {
  idle:'${uri('idle.mp4')}',
  working:'${uri('working.mp4')}',
  making_something:'${uri('making.mp4')}',
  milestone_level_up:'${uri('celebrando.mp4')}',
  waking:'${uri('waking.mp4')}',
  connecting:'${uri('idle.mp4')}',
  waiting_for_subagents:'${uri('working.mp4')}'
};
const BIQUINI = {
  idle:'${uri('biquini-idle.mp4')}',
  working:'${uri('biquini-working.mp4')}',
  making_something:'${uri('biquini-making.mp4')}',
  milestone_level_up:'${uri('biquini-celebrando.mp4')}',
  waking:'${uri('biquini-waking.mp4')}',
  connecting:'${uri('biquini-idle.mp4')}',
  waiting_for_subagents:'${uri('biquini-working.mp4')}'
};
const FIGURINHAS = {
  feliz:'${uri('feliz.png')}',
  pensando:'${uri('pensando.png')}',
  triste:'${uri('triste.png')}',
  'animada-biquini':'${uri('animada-biquini.png')}',
  'provocante-bancada':'${uri('provocante-bancada.png')}'
};
const LABELS_ESTADO = {
  idle: 'De boa',
  working: 'Pensando...',
  making_something: 'Criando ✨',
  milestone_level_up: 'Comemorando 🎉',
  waking: 'Acordando...',
  connecting: 'Conectando...',
  waiting_for_subagents: 'Aguardando...'
};

const v = document.getElementById('v'), f = document.getElementById('f'), r = document.getElementById('rotulo'), dot = document.getElementById('dot');
let atual = {estado:'idle', temperatura:null, ensolarado:null, momento_quente:false};

function render() {
  const calor = atual.momento_quente || (typeof atual.temperatura === 'number' && atual.temperatura >= LIMITE) || atual.ensolarado === true;
  document.body.classList.toggle('calor', calor);
  const nextSrc = (calor ? BIQUINI[atual.estado] : ESTADOS[atual.estado]) || ESTADOS.idle;
  if (v.getAttribute('data-src') !== nextSrc) {
    v.setAttribute('data-src', nextSrc);
    v.src = nextSrc;
    v.play().catch(() => {});
  }
  v.style.display = 'block';
  f.style.display = 'none';

  dot.className = 'dot' + (atual.estado === 'working' || atual.estado === 'making_something' ? ' working' : atual.estado === 'milestone_level_up' ? ' celebrando' : '');
  const label = LABELS_ESTADO[atual.estado] || atual.estado;
  const outfit = calor ? '☀️ Biquíni' : '🌤️ Comportada';
  const temp = typeof atual.temperatura === 'number' ? ' · ' + atual.temperatura + '°C' : '';
  r.textContent = label + ' · ' + outfit + temp;
}

const vscodeApi = acquireVsCodeApi();
const chat = document.getElementById('chat'), texto = document.getElementById('texto');
const vozBtn = document.getElementById('voz'), vozLabel = document.getElementById('voz-label');
const micBtn = document.getElementById('mic'), micLabel = document.getElementById('mic-label');
let falar = true;
let pendingBubble = null;
let audioAtual = null;
let audioObjectUrl = null;
let audioCtx = null;
let audioSource = null;

function desbloquearAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch (_) {}
}

function bolha(txt, classe, isTyping = false, sticker = null, audioData = null) {
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap ' + classe;
  const sender = document.createElement('div');
  sender.className = 'sender';
  sender.textContent = classe === 'eu' ? 'Piloto' : 'Mandy ⭐';
  wrap.appendChild(sender);
  if (isTyping || (txt && txt.trim())) {
    const d = document.createElement('div');
    d.className = 'msg';
    if (isTyping) {
      d.innerHTML = '<div class="typing"><span></span><span></span><span></span></div>';
    } else {
      d.textContent = txt;
    }
    wrap.appendChild(d);
  }
  if (sticker && FIGURINHAS[sticker]) {
    const img = document.createElement('img');
    img.className = 'figurinha';
    img.src = FIGURINHAS[sticker];
    img.alt = 'Mandy ' + sticker;
    wrap.appendChild(img);
  }
  if (audioData && audioData.base64) {
    const actions = document.createElement('div');
    actions.className = 'msg-actions';
    const btn = document.createElement('button');
    btn.className = 'play-btn';
    btn.textContent = '▶ Ouvir (' + (audioData.engine || 'Neural') + ')';
    btn.onclick = () => {
      desbloquearAudio();
      tocarAudioNeural(audioData.base64, audioData.mime, audioData.engine, txt);
    };
    actions.appendChild(btn);
    wrap.appendChild(actions);
  }
  chat.appendChild(wrap);
  chat.scrollTop = chat.scrollHeight;
  return wrap;
}

function limparThinking() {
  if (pendingBubble && pendingBubble.parentNode) {
    pendingBubble.remove();
  }
  pendingBubble = null;
}

function pararVoz() {
  if (audioSource) {
    try { audioSource.stop(); } catch (_) {}
    audioSource = null;
  }
  if (audioAtual) {
    try { audioAtual.pause(); } catch (_) {}
    audioAtual = null;
  }
  if (audioObjectUrl) {
    try { URL.revokeObjectURL(audioObjectUrl); } catch (_) {}
    audioObjectUrl = null;
  }
  if (window.speechSynthesis) speechSynthesis.cancel();
}

function base64ParaBytes(base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function tocarViaWebAudio(bytes) {
  desbloquearAudio();
  if (!audioCtx) throw new Error('sem AudioContext');
  if (audioCtx.state === 'suspended') await audioCtx.resume();
  const decoded = await audioCtx.decodeAudioData(bytes.buffer.slice(0));
  const src = audioCtx.createBufferSource();
  const gain = audioCtx.createGain();
  const now = audioCtx.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(1.0, now + 0.025);
  src.buffer = decoded;
  src.connect(gain);
  gain.connect(audioCtx.destination);
  src.start(now);
  audioSource = src;
}

async function tocarAudioNeural(base64, mime, engine, fallbackText) {
  pararVoz();
  const bytes = base64ParaBytes(base64);
  try {
    await tocarViaWebAudio(bytes);
    if (engine) vozLabel.textContent = engine;
    return;
  } catch (_) {}

  try {
    const blob = new Blob([bytes], { type: mime || 'audio/mpeg' });
    audioObjectUrl = URL.createObjectURL(blob);
    audioAtual = new Audio(audioObjectUrl);
    await audioAtual.play();
    if (engine) vozLabel.textContent = engine;
  } catch (err) {
    vozLabel.textContent = 'Clique ▶ para ouvir';
  }
}

function mandar() {
  const t = texto.value.trim();
  if (!t || pendingBubble) return;
  desbloquearAudio();
  texto.value = '';
  bolha(t, 'eu');
  pendingBubble = bolha('', 'ela', true);
  vscodeApi.postMessage({ type: 'mandy-chat', texto: t, falar });
}

document.getElementById('enviar').onclick = mandar;
texto.addEventListener('keydown', e => { if (e.key === 'Enter') mandar(); });
vozBtn.onclick = () => {
  falar = !falar;
  vozBtn.classList.toggle('active', falar);
  vozLabel.textContent = falar ? 'Voz Neural' : 'Mudo';
  if (!falar) pararVoz();
};
document.getElementById('limpar').onclick = () => {
  limparThinking();
  pararVoz();
  chat.innerHTML = '';
  bolha('Conversa zerada, piloto ⭐ Pode mandar a próxima.', 'ela');
  vscodeApi.postMessage({ type: 'mandy-limpar' });
};

window.addEventListener('message', e => {
  const data = e.data;
  if (!data) return;
  if (data.type === 'mandy-estado') {
    if (typeof data.limite === 'number') LIMITE = data.limite;
    atual = {...atual, ...data};
    render();
    return;
  }
  if (data.type === 'mandy-resposta') {
    limparThinking();
    const audioData = data.audioBase64
      ? { base64: data.audioBase64, mime: data.audioMime, engine: data.audioEngine }
      : null;
    bolha(data.texto, 'ela', false, data.figurinha || null, audioData);
    if (falar && audioData) {
      tocarAudioNeural(audioData.base64, audioData.mime, audioData.engine, data.texto);
    } else if (falar && data.audioErro) {
      vozLabel.textContent = 'Sem TTS (' + data.audioErro.slice(0, 18) + ')';
    }
  }
});

let gravando = null;
micBtn.onclick = async () => {
  if (gravando) { gravando.stop(); return; }
  if (pendingBubble) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    const rec = new MediaRecorder(stream);
    const partes = [];
    rec.ondataavailable = ev => partes.push(ev.data);
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      gravando = null;
      micBtn.classList.remove('recording');
      micLabel.textContent = 'Áudio';
      const blob = new Blob(partes, {type: rec.mimeType || 'audio/webm'});
      const buf = await blob.arrayBuffer();
      let bin = '';
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      bolha('🎤 áudio enviado', 'eu');
      pendingBubble = bolha('', 'ela', true);
      vscodeApi.postMessage({ type: 'mandy-audio', base64: btoa(bin), mime: blob.type, falar });
    };
    gravando = rec;
    rec.start();
    micBtn.classList.add('recording');
    micLabel.textContent = 'Parar';
  } catch (err) {
    bolha('Não consegui acessar o microfone aqui, piloto: ' + err.message, 'ela');
  }
};

if (window.speechSynthesis) speechSynthesis.getVoices();
render();
const historicoInicial = ${serializedHistory};
if (Array.isArray(historicoInicial) && historicoInicial.length > 0) {
  historicoInicial.forEach(item => {
    if (item && typeof item.texto === 'string') {
      bolha(item.texto, item.role === 'user' ? 'eu' : 'ela', false, item.figurinha || null);
    }
  });
} else {
  bolha('Oi, piloto ⭐ Sou a Mandy. Me pede o que quiser — pra trabalho pesado, o agente da ferramenta são minhas mãos; aqui é minha boca.', 'ela', false, 'feliz');
}
</script>
</body>
</html>`;
}

module.exports = { buildHtml };
