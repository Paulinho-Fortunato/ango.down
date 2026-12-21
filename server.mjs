import http from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReadStream, existsSync } from 'node:fs';

const execFileAsync = promisify(execFile);
const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.API_PORT || (process.argv.includes('--api') ? 4175 : (process.env.PORT || 4174)));
const ytdlp = process.env.YTDLP_PATH || 'yt-dlp';
const supportedFormats = new Set(['mp3', 'm4a', 'wav', 'opus']);
const activeJobs = new Set();
const maxJobs = 2;
const maxBytes = 80 * 1024 * 1024;
const limits = new Map();
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  if (res.headersSent || res.destroyed) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

function allowedVideoUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const id = host === 'youtu.be'
    ? parsed.pathname.split('/').filter(Boolean)[0]
    : ['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)
      ? (parsed.pathname === '/watch'
          ? parsed.searchParams.get('v')
          : parsed.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1])
      : null;
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  return `https://www.youtube.com/watch?v=${id}`;
}

async function checkTools() {
  const results = await Promise.all(['--version'].map(async (flag) => {
    try {
      const { stdout } = await execFileAsync(ytdlp, [flag], { timeout: 5000 });
      return stdout.trim();
    } catch {
      return null;
    }
  }));
  let ffmpeg = false;
  try {
    await execFileAsync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version'], { timeout: 5000 });
    ffmpeg = true;
  } catch {
    // The download route returns a useful setup error when a conversion is attempted.
  }
  return { ytdlp: Boolean(results[0]), ffmpeg, version: results[0] || null };
}

function getClientLimit(ip) {
  const now = Date.now();
  const state = limits.get(ip);
  if (!state || now - state.start > 60_000) {
    limits.set(ip, { start: now, count: 1 });
    return true;
  }
  state.count += 1;
  return state.count <= 6;
}

async function handleDownload(req, res) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 8_000) return sendJson(res, 413, { error: 'O pedido ficou grande demais.' });
  }

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    return sendJson(res, 400, { error: 'Não consegui ler esse pedido. Confira o link e tente novamente.' });
  }

  const url = allowedVideoUrl(payload.url);
  const format = String(payload.format || '').toLowerCase();
  if (!url) return sendJson(res, 400, { error: 'Use um link válido de vídeo do YouTube, como youtube.com/watch ou youtu.be.' });
  if (!supportedFormats.has(format)) return sendJson(res, 400, { error: 'Escolha MP3, M4A, WAV ou OPUS.' });
  if (payload.confirmRights !== true) return sendJson(res, 400, { error: 'Confirme que você tem autorização para baixar este conteúdo.' });

  const ip = req.socket.remoteAddress || 'unknown';
  if (!getClientLimit(ip)) return sendJson(res, 429, { error: 'Muitas tentativas em pouco tempo. Aguarde um minuto e tente de novo.' });
  if (activeJobs.size >= maxJobs) return sendJson(res, 503, { error: 'A fila está cheia agora. Tente novamente em instantes.' });

  const tools = await checkTools();
  if (!tools.ytdlp || !tools.ffmpeg) {
    return sendJson(res, 503, {
      error: 'O serviço ainda não está pronto: instale yt-dlp e FFmpeg no servidor para habilitar a conversão.',
      code: 'CONVERTER_UNAVAILABLE',
    });
  }

  const args = [
    '--no-playlist', '--no-warnings', '--quiet', '--no-progress', '--extract-audio',
    '--audio-format', format, '--audio-quality', '192K', '--output', '-',
    '--max-filesize', '80M', '--match-filter', 'duration <= 1200', url,
  ];
  const child = spawn(ytdlp, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const job = { child, startedAt: Date.now() };
  activeJobs.add(job);
  let errorText = '';
  let bytes = 0;
  let finished = false;

  const stop = () => {
    if (!finished && child.exitCode === null) child.kill('SIGTERM');
  };
  res.on('close', () => {
    if (!res.writableFinished) stop();
  });
  child.stderr.on('data', (chunk) => {
    errorText = (errorText + chunk.toString()).slice(-3000);
  });
  child.on('error', () => {
    activeJobs.delete(job);
    sendJson(res, 503, { error: 'Não foi possível iniciar o conversor. Confira a instalação de yt-dlp.' });
  });
  child.stdout.on('data', (chunk) => {
    bytes += chunk.length;
    if (bytes > maxBytes) {
      stop();
      if (!res.headersSent) sendJson(res, 413, { error: 'O áudio passa do limite de 80 MB.' });
      else res.destroy(new Error('Output size limit reached'));
      return;
    }
    if (!res.headersSent) {
      res.writeHead(200, {
        'content-type': format === 'm4a' ? 'audio/mp4' : format === 'wav' ? 'audio/wav' : format === 'opus' ? 'audio/ogg' : 'audio/mpeg',
        'content-disposition': `attachment; filename="ango-down.${format}"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'transfer-encoding': 'chunked',
      });
    }
    res.write(chunk);
  });
  child.on('close', (code) => {
    finished = true;
    activeJobs.delete(job);
    if (code === 0 && bytes > 0) {
      if (!res.writableEnded && !res.destroyed) res.end();
      return;
    }
    if (res.headersSent) {
      res.destroy(new Error('Audio conversion failed'));
      return;
    }
    const tooLong = /duration|match filter/i.test(errorText);
    sendJson(res, 422, {
      error: tooLong
        ? 'Esse vídeo ultrapassa o limite de 20 minutos.'
        : 'Não consegui converter esse link. Confira se o vídeo está público e tente novamente.',
    });
  });
}

function serveStatic(req, res) {
  const dist = join(root, 'dist');
  const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  const safePath = normalize(pathname).replace(/^([/\\]|\.\.(?:[/\\]|$))+/, '');
  let file = join(dist, safePath || 'index.html');
  if (!file.startsWith(dist)) file = join(dist, 'index.html');
  if (!existsSync(file) || pathname.endsWith('/')) file = join(dist, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Frontend não encontrado. Rode npm run build primeiro.');
    return;
  }
  res.writeHead(200, { 'content-type': mimeTypes[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/health') {
      const tools = await checkTools();
      return sendJson(res, 200, { ready: tools.ytdlp && tools.ffmpeg, ...tools });
    }
    if (req.method === 'POST' && req.url === '/api/download') return await handleDownload(req, res);
    if (req.url?.startsWith('/api/')) return sendJson(res, 404, { error: 'Rota não encontrada.' });
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res);
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (error) {
    if (!res.headersSent) sendJson(res, 500, { error: 'Algo deu errado ao processar esse link.' });
    else res.destroy(error);
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`ango.down API e site em http://0.0.0.0:${port}`);
});
