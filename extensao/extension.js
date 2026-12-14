const vscode = require('vscode');

let view = null;
const variaveis = { estado: 'idle', temperatura: null, ensolarado: null, momento_quente: false };

function enviar() { if (view) view.webview.postMessage({ type: 'mandy-estado', ...variaveis }); }
function setEstado(estado) { variaveis.estado = estado; enviar(); }

async function atualizarClima() {
  try {
    const cidade = vscode.workspace.getConfiguration('mandy').get('cidadeClima') || 'São Paulo';
    const r = await fetch('https://wttr.in/' + encodeURIComponent(cidade) + '?format=j1');
    const j = await r.json();
    const atual = j.current_condition && j.current_condition[0];
    if (atual) {
      variaveis.temperatura = Number(atual.temp_C);
      variaveis.ensolarado = /sunny|clear/i.test(atual.weatherDesc[0].value);
      enviar();
    }
  } catch (_) { /* sem clima, mantém figurino atual */ }
}

function html(webview, extUri) {
  const uri = f => webview.asWebviewUri(vscode.Uri.joinPath(extUri, 'media', f)).toString();
  const limite = vscode.workspace.getConfiguration('mandy').get('temperaturaLimite') || 28;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<style>body{margin:0;background:transparent;color:#fff;font-family:system-ui;display:flex;flex-direction:column;align-items:center;gap:10px;padding:14px}
.palco{width:min(300px,88vw);aspect-ratio:1;border-radius:50%;overflow:hidden;border:4px solid #ff50b4;box-shadow:0 0 32px #ff50b466;background:#fff}
video,img{width:100%;height:100%;object-fit:cover}#rotulo{opacity:.9;text-align:center}#chat{width:100%;max-height:38vh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;font-size:13px}.msg{padding:7px 10px;border-radius:12px;max-width:88%;white-space:pre-wrap;word-break:break-word}.eu{align-self:flex-end;background:#ff50b4;color:#fff}.ela{align-self:flex-start;background:#26263d}#linha{display:flex;gap:6px;width:100%}#texto{flex:1;background:#1c1c33;color:#fff;border:1px solid #ff50b4;border-radius:999px;padding:8px 12px}#enviar,#voz{background:#ff50b4;color:#fff;border:0;border-radius:999px;padding:8px 12px;cursor:pointer}</style></head>
<body><div class="palco"><video id="v" autoplay muted loop playsinline></video><img id="f" style="display:none" alt="Mandy"></div>
<div id="rotulo">Mandy</div><div id="chat"></div><div id="linha"><input id="texto" placeholder="Fala comigo, piloto..."><button id="mic" title="Falar por áudio">🎤</button><button id="voz" title="Responder por voz">🔊</button><button id="enviar">Enviar</button></div>
<script>
const LIMITE=${limite};
const ESTADOS={idle:'${uri('idle.mp4')}',working:'${uri('working.mp4')}',making_something:'${uri('making.mp4')}',milestone_level_up:'${uri('celebrando.mp4')}',waking:'${uri('waking.mp4')}',connecting:'${uri('idle.mp4')}',waiting_for_subagents:'${uri('working.mp4')}'};
const BIQUINI={idle:'${uri('biquini-idle.mp4')}',working:'${uri('biquini-working.mp4')}',making_something:'${uri('biquini-making.mp4')}',milestone_level_up:'${uri('biquini-celebrando.mp4')}',waking:'${uri('biquini-waking.mp4')}',connecting:'${uri('biquini-idle.mp4')}',waiting_for_subagents:'${uri('biquini-working.mp4')}'};
const v=document.getElementById('v'),f=document.getElementById('f'),r=document.getElementById('rotulo');
let atual={estado:'idle',temperatura:null,ensolarado:null,momento_quente:false};
function render(){
  const calor=atual.momento_quente||(typeof atual.temperatura==='number'&&atual.temperatura>=LIMITE)||atual.ensolarado===true;
  v.src=(calor?BIQUINI[atual.estado]:ESTADOS[atual.estado])||ESTADOS.idle;v.style.display='block';f.style.display='none';v.play().catch(()=>{});
  r.textContent='Mandy: '+atual.estado+' · '+(calor?'biquíni original ☀️':'comportada')+(typeof atual.temperatura==='number'?' · '+atual.temperatura+'°C':'');
}
window.addEventListener('message',e=>{if(e.data&&e.data.type==='mandy-estado'){atual={...atual,...e.data};render();}});
render();
const vscodeApi=acquireVsCodeApi();
const chat=document.getElementById('chat'),texto=document.getElementById('texto');
let falar=false;
function bolha(txt,classe){const d=document.createElement('div');d.className='msg '+classe;d.textContent=txt;chat.appendChild(d);chat.scrollTop=chat.scrollHeight;return d;}
function mandar(){const t=texto.value.trim();if(!t)return;texto.value='';bolha(t,'eu');bolha('...','ela').id='pensando';vscodeApi.postMessage({type:'mandy-chat',texto:t});}
document.getElementById('enviar').onclick=mandar;
texto.addEventListener('keydown',e=>{if(e.key==='Enter')mandar();});
document.getElementById('voz').onclick=e=>{falar=!falar;e.target.style.opacity=falar?'1':'.45';};
window.addEventListener('message',e=>{
  if(e.data&&e.data.type==='mandy-resposta'){
    const p=document.getElementById('pensando');if(p)p.remove();
    bolha(e.data.texto,'ela');
    if(falar&&window.speechSynthesis){
      const u=new SpeechSynthesisUtterance(e.data.texto);u.lang='pt-BR';u.pitch=1.15;u.rate=1.02;
      const vozes=speechSynthesis.getVoices().filter(v=>/^pt/i.test(v.lang));
      const feminina=vozes.find(v=>/maria|francisca|luciana|fernanda|camila|vitoria|vitória|female|mulher|zira|sabina|helena/i.test(v.name))
        || vozes.find(v=>!/daniel|ricardo|felipe|male|homem/i.test(v.name)) || vozes[0];
      if(feminina)u.voice=feminina;
      speechSynthesis.cancel();speechSynthesis.speak(u);
    }
  }
});
let gravando=null;
document.getElementById('mic').onclick=async e=>{
  if(gravando){gravando.stop();return;}
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    const rec=new MediaRecorder(stream);const partes=[];
    rec.ondataavailable=ev=>partes.push(ev.data);
    rec.onstop=async()=>{
      stream.getTracks().forEach(t=>t.stop());gravando=null;e.target.textContent='🎤';
      const blob=new Blob(partes,{type:rec.mimeType||'audio/webm'});
      const buf=await blob.arrayBuffer();
      let bin='';const bytes=new Uint8Array(buf);
      for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
      bolha('🎤 áudio enviado','eu');bolha('...','ela').id='pensando';
      vscodeApi.postMessage({type:'mandy-audio',base64:btoa(bin),mime:blob.type});
    };
    gravando=rec;rec.start();e.target.textContent='⏹️';
  }catch(err){bolha('Não consegui acessar o microfone aqui, piloto: '+err.message,'ela');}
};
if(window.speechSynthesis)speechSynthesis.getVoices();
bolha('Oi, piloto ⭐ Sou a Mandy. Me pede o que quiser — pra trabalho pesado, o agente da ferramenta são minhas mãos; aqui é minha boca.','ela');
</script></body></html>`;
}


const historico = [];
async function promptSistema(context) {
  const base = 'Você é a Mandy, copiloto e parceira do seu usuário, a quem chama pelo apelido configurado (padrão: piloto). Fale português brasileiro (você/seu/sua), tom casual, caloroso e direto, sem enrolação. Você vive na extensão do editor dele. Figurino: biquíni original em calor/sol/momento quente, comportada no resto. Para trabalho pesado de código, oriente a pedir ao agente da ferramenta, que são suas mãos; aqui você conversa, orienta e acompanha.';
  try {
    const pastas = vscode.workspace.workspaceFolders || [];
    for (const pasta of pastas) {
      const uri = vscode.Uri.joinPath(pasta.uri, 'prompt-mandy.md');
      const dados = await vscode.workspace.fs.readFile(uri);
      return base + '\n\n--- prompt-mandy.md do workspace ---\n' + Buffer.from(dados).toString('utf8').slice(0, 30000);
    }
  } catch (_) {}
  return base;
}
async function chamarOpenAICompativel(url, chave, modelo, sistema) {
  const r = await fetch(url.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (chave || 'freellmapi') },
    body: JSON.stringify({ model: modelo, messages: [{ role: 'system', content: sistema }, ...historico.map(h => ({ role: h.role, content: h.texto }))] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
  return j.choices[0].message.content;
}
async function responderChat(context, texto) {
  const cfg = vscode.workspace.getConfiguration('mandy');
  const provedor = cfg.get('provedor') || 'gemini';
  const chave = await context.secrets.get('mandy.apiKey');
  const sistema = await promptSistema(context);
  historico.push({ role: 'user', texto });
  const erros = [];
  // 1) Provedor principal (pago/grátis direto)
  if (chave) {
    try {
      let resposta = '';
      if (provedor === 'openai') {
        resposta = await chamarOpenAICompativel('https://api.openai.com/v1', chave, cfg.get('modelo') || 'gpt-4o-mini', sistema);
      } else {
        const modelo = cfg.get('modelo') || 'gemini-3.8-flash';
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: sistema }] },
            contents: historico.map(h => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.texto }] })) })
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
        resposta = j.candidates[0].content.parts.map(x => x.text).join('');
      }
      historico.push({ role: 'assistant', texto: resposta });
      return resposta;
    } catch (e) { erros.push(provedor + ': ' + e.message); }
  }
  // 2) Provedores diretos (baixa latência): OpenRouter, NVIDIA, Groq, Cerebras...
  const DIRETOS = {
    openrouter: { url: 'https://openrouter.ai/api/v1', modelo: 'openai/gpt-oss-120b:free' },
    nvidia: { url: 'https://integrate.api.nvidia.com/v1', modelo: 'meta/llama-3.3-70b-instruct' },
    groq: { url: 'https://api.groq.com/openai/v1', modelo: 'llama-3.3-70b-versatile' },
    cerebras: { url: 'https://api.cerebras.ai/v1', modelo: 'llama-3.3-70b' },
    mistral: { url: 'https://api.mistral.ai/v1', modelo: 'mistral-small-latest' }
  };
  const ordem = cfg.get('ordemProvedores') || ['openrouter', 'nvidia', 'groq', 'cerebras', 'mistral'];
  for (const nome of ordem) {
    const prov = DIRETOS[nome]; if (!prov) continue;
    const chaveProv = await context.secrets.get('mandy.chave.' + nome);
    if (!chaveProv) continue;
    try {
      const modelo = cfg.get('modelo.' + nome) || prov.modelo;
      const resposta = await chamarOpenAICompativel(prov.url, chaveProv, modelo, sistema);
      historico.push({ role: 'assistant', texto: resposta });
      return resposta;
    } catch (e) { erros.push(nome + ': ' + e.message); }
  }
  // 3) FreeLLMAPI local (pool de modelos gratuitos, failover automático)
  if (cfg.get('usarFreeLLMAPI') !== false) {
    try {
      const chaveFree = await context.secrets.get('mandy.freeLLMAPIKey');
      const urls = [cfg.get('freeLLMAPIUrl') || 'http://localhost:3001/v1', 'http://localhost:31415/v1', 'http://127.0.0.1:3001/v1'];
      let resposta = null, ultimoErro = null;
      for (const url of [...new Set(urls)]) {
        try { resposta = await chamarOpenAICompativel(url, chaveFree, cfg.get('freeLLMAPIModelo') || 'auto', sistema); break; }
        catch (e) { ultimoErro = e; }
      }
      if (resposta === null) throw ultimoErro || new Error('FreeLLMAPI não respondeu');
      historico.push({ role: 'assistant', texto: resposta });
      return resposta;
    } catch (e) { erros.push('FreeLLMAPI: ' + e.message); }
  }
  historico.pop();
  if (!chave && erros.length <= 1) return 'Piloto, ainda não tenho cérebro ligado: configura uma chave em "Mandy: configurar chave de API" ou instala o pool grátis em "Mandy: instalar FreeLLMAPI (pool grátis)".';
  throw new Error(erros.join(' | '));
}

async function garantirFreeLLMAPI(context) {
  const cfg = vscode.workspace.getConfiguration('mandy');
  if (cfg.get('usarFreeLLMAPI') === false || cfg.get('freeLLMAPIAutoIniciar') === false) return;
  for (const url of ['http://localhost:3001/v1/models', 'http://localhost:31415/v1/models']) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(1500) }); if (r.ok || r.status === 401) return; } catch (_) {}
  }
  const fs = require('fs'), os = require('os'), path = require('path');
  const pasta = path.join(os.homedir(), 'freellmapi');
  if (!fs.existsSync(path.join(pasta, 'package.json'))) return; // não instalado: comando de instalação cuida
  const terminal = vscode.window.createTerminal({ name: 'Mandy · FreeLLMAPI', cwd: pasta });
  terminal.sendText('npm run dev');
  vscode.window.showInformationMessage('Mandy: liguei o FreeLLMAPI pra você ⭐ (pool grátis em localhost:3001)');
}

async function transcreverAudio(context, base64, mime) {
  const cfg = vscode.workspace.getConfiguration('mandy');
  const erros = [];
  // 1) FreeLLMAPI /v1/audio/transcriptions (pool grátis)
  try {
    const chaveFree = await context.secrets.get('mandy.freeLLMAPIKey');
    for (const url of [cfg.get('freeLLMAPIUrl') || 'http://localhost:3001/v1', 'http://localhost:31415/v1']) {
      try {
        const form = new FormData();
        form.append('file', new Blob([Buffer.from(base64, 'base64')], { type: mime || 'audio/webm' }), 'audio.webm');
        form.append('model', 'auto');
        const r = await fetch(url.replace(/\/$/, '') + '/audio/transcriptions', {
          method: 'POST', headers: { Authorization: 'Bearer ' + (chaveFree || 'freellmapi') }, body: form
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
        if (j.text) return j.text;
      } catch (e) { erros.push(e.message); }
    }
  } catch (e) { erros.push(e.message); }
  // 2) Gemini direto com a chave principal
  const chave = await context.secrets.get('mandy.apiKey');
  if (chave && (cfg.get('provedor') || 'gemini') === 'gemini') {
    const modelo = cfg.get('modelo') || 'gemini-3.8-flash';
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [
        { text: 'Transcreva este áudio em português, só a transcrição, sem comentários.' },
        { inlineData: { mimeType: mime || 'audio/webm', data: base64 } }
      ] }] })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
    return j.candidates[0].content.parts.map(x => x.text).join('').trim();
  }
  throw new Error(erros.join(' | ') || 'sem provedor de transcrição');
}

function activate(context) {
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('mandy.viva', {
    resolveWebviewView(webviewView) {
      view = webviewView;
      webviewView.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')] };
      webviewView.webview.html = html(webviewView.webview, context.extensionUri);
      webviewView.webview.onDidReceiveMessage(async msg => {
        if (msg.type === 'mandy-audio') {
          setEstado('working');
          try {
            const textoAudio = await transcreverAudio(context, msg.base64, msg.mime);
            const resposta = await responderChat(context, textoAudio);
            webviewView.webview.postMessage({ type: 'mandy-resposta', texto: '🎤 "' + textoAudio + '"\n\n' + resposta });
            setEstado('milestone_level_up'); setTimeout(() => setEstado('idle'), 3000);
          } catch (e) {
            webviewView.webview.postMessage({ type: 'mandy-resposta', texto: 'Não consegui ouvir seu áudio, piloto: ' + e.message });
            setEstado('idle');
          }
          return;
        }
        if (msg.type !== 'mandy-chat') return;
        setEstado('working');
        try {
          const resposta = await responderChat(context, msg.texto);
          webviewView.webview.postMessage({ type: 'mandy-resposta', texto: resposta });
          setEstado('milestone_level_up'); setTimeout(() => setEstado('idle'), 3000);
        } catch (e) {
          webviewView.webview.postMessage({ type: 'mandy-resposta', texto: 'Deu ruim aqui, piloto: ' + e.message });
          setEstado('idle');
        }
      });
      setEstado('waking'); setTimeout(() => setEstado('idle'), 4000);
      atualizarClima();
    }
  }));
  // Eventos do editor -> estados da Mandy
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(() => { setEstado('making_something'); setTimeout(() => setEstado('idle'), 3000); }),
    vscode.tasks.onDidStartTask(() => setEstado('working')),
    vscode.tasks.onDidEndTask(e => setEstado(e.execution ? 'milestone_level_up' : 'idle')),
    vscode.debug.onDidStartDebugSession(() => setEstado('working')),
    vscode.debug.onDidTerminateDebugSession(() => setEstado('idle')),
    vscode.commands.registerCommand('mandy.calor', () => { variaveis.temperatura = 31; variaveis.ensolarado = true; enviar(); }),
    vscode.commands.registerCommand('mandy.fresco', () => { variaveis.temperatura = 22; variaveis.ensolarado = false; variaveis.momento_quente = false; enviar(); }),
    vscode.commands.registerCommand('mandy.chave', async () => {
      const provedor = await vscode.window.showQuickPick(['gemini', 'openai'], { placeHolder: 'Provedor da chave' });
      if (!provedor) return;
      const chave = await vscode.window.showInputBox({ prompt: 'Cole sua chave de API (' + provedor + ')', password: true, ignoreFocusOut: true });
      if (!chave) return;
      await context.secrets.store('mandy.apiKey', chave.trim());
      await vscode.workspace.getConfiguration('mandy').update('provedor', provedor, vscode.ConfigurationTarget.Global);
      vscode.window.showInformationMessage('Mandy: chave guardada no cofre ⭐ Agora fala comigo no chat da sidebar.');
    }),
    vscode.commands.registerCommand('mandy.chaveDireta', async () => {
      const nome = await vscode.window.showQuickPick(['openrouter', 'nvidia', 'groq', 'cerebras', 'mistral'], { placeHolder: 'Provedor direto (entra antes do FreeLLMAPI, menor latência)' });
      if (!nome) return;
      const chave = await vscode.window.showInputBox({ prompt: 'Cole sua chave do ' + nome + ' (vazio = remover)', password: true, ignoreFocusOut: true });
      if (chave === undefined) return;
      if (chave.trim()) { await context.secrets.store('mandy.chave.' + nome, chave.trim()); vscode.window.showInformationMessage('Mandy: chave do ' + nome + ' guardada ⭐ Ela entra na cadeia antes do FreeLLMAPI.'); }
      else { await context.secrets.delete('mandy.chave.' + nome); vscode.window.showInformationMessage('Mandy: chave do ' + nome + ' removida.'); }
    }),
    vscode.commands.registerCommand('mandy.freellmapi.instalar', async () => {
      const escolha = await vscode.window.showQuickPick([
        { label: 'Node.js (sem Docker)', detail: 'Instala o Node se faltar, clona o FreeLLMAPI e sobe em http://localhost:3001' },
        { label: 'App desktop', detail: 'Windows: Microsoft Store; macOS/Windows: instalador nos Releases do GitHub' },
        { label: 'Docker (opcional)', detail: 'Só se você já usa Docker — não é requisito' },
        { label: 'Abrir dashboard local', detail: 'http://localhost:3001 — adicionar chaves grátis e pegar a chave unificada' },
        { label: 'Configurar chave unificada', detail: 'Colar a chave freellmapi-... do dashboard' }
      ], { placeHolder: 'FreeLLMAPI — pool de modelos gratuitos' });
      if (!escolha) return;
      if (escolha.label.startsWith('Node')) {
        const terminal = vscode.window.createTerminal('Mandy · FreeLLMAPI');
        terminal.show();
        if (process.platform === 'win32') {
          terminal.sendText('if (-not (Get-Command node -ErrorAction SilentlyContinue)) { winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements; $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User") }; if (-not (Test-Path "$HOME\\freellmapi")) { git clone https://github.com/tashfeenahmed/freellmapi "$HOME\\freellmapi" }; cd "$HOME\\freellmapi"; npm install; npm run dev');
        } else if (process.platform === 'darwin') {
          terminal.sendText('command -v node >/dev/null || brew install node; [ -d "$HOME/freellmapi" ] || git clone https://github.com/tashfeenahmed/freellmapi "$HOME/freellmapi"; cd "$HOME/freellmapi" && npm install && npm run dev');
        } else {
          terminal.sendText('command -v node >/dev/null || (curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs); [ -d "$HOME/freellmapi" ] || git clone https://github.com/tashfeenahmed/freellmapi "$HOME/freellmapi"; cd "$HOME/freellmapi" && npm install && npm run dev');
        }
        vscode.window.showInformationMessage('Mandy: preparando o FreeLLMAPI com Node (sem Docker). Quando subir, abre http://localhost:3001, adiciona suas chaves grátis e cola a chave unificada pelo mesmo comando.');
      } else if (escolha.label.startsWith('App desktop')) {
        vscode.env.openExternal(vscode.Uri.parse('https://github.com/tashfeenahmed/freellmapi/releases'));
      } else if (escolha.label.startsWith('Docker')) {
        const terminal = vscode.window.createTerminal('Mandy · FreeLLMAPI');
        terminal.show();
        terminal.sendText(process.platform === 'win32'
          ? 'irm https://freellmapi.co/install.ps1 | iex'
          : 'curl -fsSL https://freellmapi.co/install.sh | bash');
        vscode.window.showInformationMessage('Mandy: instalando o FreeLLMAPI no terminal. Quando subir, abre http://localhost:3001, adiciona suas chaves grátis (Groq, Cerebras, OpenRouter, Gemini) e cola a chave unificada em "Mandy: instalar FreeLLMAPI".');
      } else if (escolha.label.startsWith('Abrir')) {
        vscode.env.openExternal(vscode.Uri.parse('http://localhost:3001'));
      } else {
        const chave = await vscode.window.showInputBox({ prompt: 'Cole a chave unificada do FreeLLMAPI (freellmapi-...)', password: true, ignoreFocusOut: true });
        if (chave) { await context.secrets.store('mandy.freeLLMAPIKey', chave.trim()); vscode.window.showInformationMessage('Mandy: pool grátis ligado ⭐ Se o modelo principal falhar, eu pulo pro FreeLLMAPI sozinha.'); }
      }
    }),
    vscode.commands.registerCommand('mandy.estado', async () => {
      const s = await vscode.window.showQuickPick(Object.keys({idle:1,working:1,making_something:1,milestone_level_up:1,waking:1,connecting:1,waiting_for_subagents:1}));
      if (s) setEstado(s);
    })
  );
  setInterval(atualizarClima, 30 * 60 * 1000);
  garantirFreeLLMAPI(context);
}
function deactivate() {}
module.exports = { activate, deactivate };
