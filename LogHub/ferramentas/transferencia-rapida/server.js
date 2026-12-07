'use strict';
// Transferência Rápida — servidor local para trocar arquivos entre celular e PC pelo navegador.
// Sem dependências: só precisa do Node.js (v16+).

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { pipeline } = require('stream');
const { execFile, exec } = require('child_process');

const PORT = Number(process.env.PORT) || 8787;
const ROOT = __dirname;
const DIR = path.resolve(process.env.PASTA || path.join(ROOT, 'compartilhado'));
const CONFIG = path.join(ROOT, 'config.json');
const BUF = 4 * 1024 * 1024; // buffers grandes = menos syscalls = mais velocidade

fs.mkdirSync(DIR, { recursive: true });

// Token fixo (salvo em config.json) para o link/QR continuar valendo entre reinícios.
let config = {};
try { config = JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { /* primeira execução */ }
if (!config.token) {
  config.token = crypto.randomBytes(5).toString('hex');
  fs.writeFileSync(CONFIG, JSON.stringify(config, null, 2));
}
const TOKEN = process.env.TOKEN || config.token;

const INDEX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'));
const NEGADO = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Acesso negado</title><body style="font-family:system-ui;background:#0f1115;color:#e7e9ee;display:grid;place-items:center;height:100vh;margin:0;text-align:center;padding:20px">
<div><h2>🔒 Acesso negado</h2><p>Abra pelo QR code ou pelo link mostrado na tela do PC.</p></div></body>`;

// ---------- utilidades ----------
const textos = []; // textos rápidos (memória)

function fmt(b) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return (i ? b.toFixed(1) : b) + ' ' + u[i];
}

function redes() {
  const out = [];
  for (const [nome, lista] of Object.entries(os.networkInterfaces())) {
    for (const a of lista || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push({ nome, ip: a.address });
    }
  }
  const peso = ip => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : ip.startsWith('169.254.') ? 9 : 5;
  out.sort((a, b) => peso(a.ip) - peso(b.ip));
  return out.map(r => ({ ...r, url: `http://${r.ip}:${PORT}/?t=${TOKEN}` }));
}

function igual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function cookie(req, k) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + k + '=([^;]+)'));
  return m ? m[1] : null;
}

function autorizado(req, url) {
  const t = url.searchParams.get('t') || req.headers['x-token'] || cookie(req, 'pt');
  return !!t && igual(t, TOKEN);
}

function nomeSeguro(nome) {
  let n = path.basename(String(nome || '').replace(/\\/g, '/'))
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().replace(/^\.+/, '');
  if (!n) n = 'arquivo';
  return n.slice(0, 200);
}

function caminhoArquivo(nome) {
  const n = path.basename(nome);
  if (!n || n !== nome || n.startsWith('.')) return null;
  return path.join(DIR, n);
}

function caminhoLivre(nome) {
  let p = path.join(DIR, nome);
  if (!fs.existsSync(p)) return p;
  const ext = path.extname(nome), base = nome.slice(0, nome.length - ext.length);
  for (let i = 1; ; i++) {
    p = path.join(DIR, `${base} (${i})${ext}`);
    if (!fs.existsSync(p)) return p;
  }
}

function enviar(res, status, corpo, tipo = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': tipo, 'Cache-Control': 'no-store' });
  res.end(corpo);
}
const json = (res, status, obj) => enviar(res, status, JSON.stringify(obj), 'application/json; charset=utf-8');

function lerCorpo(req, limite = 1024 * 1024) {
  return new Promise((ok, erro) => {
    const partes = []; let tam = 0;
    req.on('data', c => { tam += c.length; if (tam > limite) { erro(new Error('Texto grande demais')); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes).toString('utf8')));
    req.on('error', erro);
  });
}

// ---------- arquivos ----------
async function listar() {
  const ents = await fsp.readdir(DIR, { withFileTypes: true });
  const out = [];
  for (const e of ents) {
    if (!e.isFile() || e.name.startsWith('.')) continue;
    try {
      const st = await fsp.stat(path.join(DIR, e.name));
      out.push({ nome: e.name, tamanho: st.size, data: st.mtimeMs });
    } catch { /* sumiu no meio */ }
  }
  return out.sort((a, b) => b.data - a.data);
}

function receber(req, res, url) {
  const nome = nomeSeguro(url.searchParams.get('name'));
  const tmp = path.join(DIR, `.upload-${crypto.randomBytes(6).toString('hex')}`);
  const t0 = Date.now();
  pipeline(req, fs.createWriteStream(tmp, { highWaterMark: BUF }), async err => {
    if (err) {
      fsp.unlink(tmp).catch(() => {});
      if (!res.headersSent && !res.destroyed) json(res, 500, { erro: 'Envio interrompido' });
      return;
    }
    try {
      const destino = caminhoLivre(nome);
      await fsp.rename(tmp, destino);
      const st = await fsp.stat(destino);
      const s = Math.max((Date.now() - t0) / 1000, 0.001);
      console.log(`  ⬇ recebido  ${path.basename(destino)}  (${fmt(st.size)} em ${s.toFixed(1)}s · ${fmt(st.size / s)}/s)`);
      json(res, 200, { nome: path.basename(destino), tamanho: st.size });
    } catch (e) {
      fsp.unlink(tmp).catch(() => {});
      json(res, 500, { erro: e.message });
    }
  });
}

async function baixar(req, res, nome) {
  const fp = caminhoArquivo(nome);
  if (!fp) return enviar(res, 400, 'Nome inválido');
  let st;
  try { st = await fsp.stat(fp); } catch { return enviar(res, 404, 'Arquivo não encontrado'); }
  if (!st.isFile()) return enviar(res, 404, 'Arquivo não encontrado');

  const ascii = nome.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const utf8 = encodeURIComponent(nome).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  const headers = {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };

  // Suporte a Range: permite retomar download interrompido.
  let inicio = 0, fim = st.size - 1, status = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec((req.headers.range || '').trim());
  if (m && (m[1] || m[2]) && st.size > 0) {
    if (m[1]) { inicio = +m[1]; if (m[2]) fim = Math.min(+m[2], st.size - 1); }
    else inicio = Math.max(0, st.size - +m[2]);
    if (inicio > fim || inicio >= st.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      return res.end();
    }
    status = 206;
    headers['Content-Range'] = `bytes ${inicio}-${fim}/${st.size}`;
  }
  headers['Content-Length'] = st.size === 0 ? 0 : fim - inicio + 1;
  res.writeHead(status, headers);
  if (req.method === 'HEAD' || st.size === 0) return res.end();
  if (status === 200) console.log(`  ⬆ enviando  ${nome}  (${fmt(st.size)})`);
  pipeline(fs.createReadStream(fp, { start: inicio, end: fim, highWaterMark: BUF }), res, () => {});
}

// ---------- modo cabo (ADB) ----------
function candidatosAdb() {
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const c = [path.join(ROOT, 'platform-tools', exe)];
  if (process.env.LOCALAPPDATA) c.push(path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', exe));
  if (process.env.ANDROID_HOME) c.push(path.join(process.env.ANDROID_HOME, 'platform-tools', exe));
  return c.filter(p => fs.existsSync(p)).concat('adb');
}

function ativarCabo() {
  const cands = candidatosAdb();
  return new Promise(resolve => {
    const tentar = i => {
      if (i >= cands.length) return resolve({ ok: false, msg: 'ADB não encontrado. Coloque a pasta "platform-tools" ao lado do server.js (veja o LEIA-ME) ou use a Ancoragem USB.' });
      execFile(cands[i], ['reverse', `tcp:${PORT}`, `tcp:${PORT}`], { timeout: 15000, windowsHide: true }, (err, _out, stderr) => {
        if (!err) return resolve({ ok: true, msg: 'Modo cabo ativo! No celular abra o endereço "localhost" (QR da opção USB).' });
        if (err.code === 'ENOENT') return tentar(i + 1);
        const txt = String(stderr || err.message);
        if (/no devices|not found/i.test(txt)) return resolve({ ok: false, msg: 'Nenhum celular detectado. Ligue o cabo e ative a Depuração USB.' });
        if (/unauthorized/i.test(txt)) return resolve({ ok: false, msg: 'Autorize a depuração USB na tela do celular e tente de novo.' });
        if (/more than one/i.test(txt)) return resolve({ ok: false, msg: 'Mais de um aparelho conectado. Deixe só o celular.' });
        resolve({ ok: false, msg: txt.trim().slice(0, 200) });
      });
    };
    tentar(0);
  });
}

function abrir(alvo) {
  if (process.platform === 'win32') exec(`start "" "${alvo}"`);
  else execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [alvo], () => {});
}

// ---------- rotas ----------
const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { return enviar(res, 400, 'URL inválida'); }
  const p = url.pathname, met = req.method;

  try {
    if (!autorizado(req, url)) {
      if (met === 'GET' && p === '/') return enviar(res, 401, NEGADO, 'text/html; charset=utf-8');
      return json(res, 401, { erro: 'Não autorizado' });
    }

    if (met === 'GET' && p === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Set-Cookie': `pt=${TOKEN}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`,
      });
      return res.end(INDEX);
    }

    if (met === 'GET' && p === '/api/info') {
      return json(res, 200, { host: os.hostname(), pasta: DIR, porta: PORT, redes: redes(), usb: `http://localhost:${PORT}/?t=${TOKEN}` });
    }

    if (met === 'GET' && p === '/api/files') return json(res, 200, await listar());

    if (met === 'PUT' && p === '/api/upload') return receber(req, res, url);

    if ((met === 'GET' || met === 'HEAD') && p.startsWith('/d/')) return baixar(req, res, decodeURIComponent(p.slice(3)));

    if (met === 'DELETE' && p.startsWith('/api/files/')) {
      const fp = caminhoArquivo(decodeURIComponent(p.slice('/api/files/'.length)));
      if (!fp) return json(res, 400, { erro: 'Nome inválido' });
      await fsp.unlink(fp).catch(() => {});
      return json(res, 200, { ok: true });
    }

    if (p === '/api/text') {
      if (met === 'GET') return json(res, 200, textos);
      if (met === 'POST') {
        const t = await lerCorpo(req);
        if (t.trim()) {
          textos.unshift({ id: crypto.randomBytes(4).toString('hex'), texto: t, data: Date.now() });
          textos.length = Math.min(textos.length, 30);
        }
        return json(res, 200, textos);
      }
      if (met === 'DELETE') { textos.length = 0; return json(res, 200, textos); }
    }

    if (met === 'POST' && p === '/api/usb') return json(res, 200, await ativarCabo());

    if (met === 'POST' && p === '/api/abrir-pasta') { abrir(DIR); return json(res, 200, { ok: true }); }

    enviar(res, 404, 'Não encontrado');
  } catch (e) {
    console.error('  erro:', e.message);
    if (!res.headersSent) json(res, 500, { erro: e.message }); else res.destroy();
  }
});

// Sem limite de tempo por requisição (arquivos grandes demoram).
server.requestTimeout = 0;
server.timeout = 0;
server.headersTimeout = 60000;
server.keepAliveTimeout = 65000;

server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`\n  A porta ${PORT} já está em uso. O programa já está aberto em outra janela?\n`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', async () => {
  const local = `http://localhost:${PORT}/?t=${TOKEN}`;
  console.log('\n  ⚡ Transferência Rápida rodando\n');
  console.log(`  Pasta:   ${DIR}`);
  console.log(`  No PC:   ${local}\n`);
  console.log('  No celular (mesma rede / ancoragem USB):');
  for (const r of redes()) console.log(`    ${r.url}   [${r.nome}]`);
  const cabo = await ativarCabo();
  if (cabo.ok) console.log(`\n  🔌 Cabo USB (ADB) ativo → no celular abra: ${local}`);
  console.log('\n  Deixe esta janela aberta. Ctrl+C para fechar.\n');
  if (!process.env.NAO_ABRIR) abrir(local);
});
