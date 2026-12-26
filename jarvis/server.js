import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { JsonFile, UserError } from './lib/util.js';
import { Goals, seedGoals } from './lib/goals.js';
import { Weather } from './lib/weather.js';
import { Google } from './lib/google.js';
import { Fish, Groq } from './lib/voice.js';
import { Assistant } from './lib/assistant.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const LOOPBACK = ['127.0.0.1', 'localhost', '::1'];
const digest = s => createHash('sha256').update(s).digest();

export function createApp(env) {
  const port = Number(env.PORT || 3000), host = env.HOST || '127.0.0.1', local = LOOPBACK.includes(host);
  if (!local && !(env.JARVIS_PASSWORD?.length >= 12 && env.PUBLIC_URL))
    throw new Error('To run beyond this computer, set PUBLIC_URL and a JARVIS_PASSWORD of at least 12 characters. Without them anyone could use your keys and read your email.');
  const publicUrl = (env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  const hosts = new Set([new URL(publicUrl).host]);
  if (local) for (const h of ['localhost', '127.0.0.1', '[::1]']) hosts.add(`${h}:${port}`);

  const dir = env.DATA_DIR || path.join(ROOT, 'data');
  const groq = new Groq(env), fish = new Fish(env), weather = new Weather(env);
  const goals = new Goals(new JsonFile(path.join(dir, 'goals.json'), seedGoals()));
  const history = new JsonFile(path.join(dir, 'history.json'), []);
  const google = new Google(env, new JsonFile(path.join(dir, 'google.json'), {}), publicUrl);
  const assistant = new Assistant({ groq, goals, weather, google, history });

  const body = async (req, max) => {
    const chunks = []; let n = 0;
    for await (const c of req) { if ((n += c.length) > max) throw new UserError('That is too large.', 413); chunks.push(c); }
    return Buffer.concat(chunks);
  };
  const json = async req => {
    try { return JSON.parse(await body(req, 64e3)) ?? {}; } catch (e) { throw e instanceof UserError ? e : new UserError('Bad request.'); }
  };

  const routes = {
    'GET /api/status': () => ({ groq: !!groq.key, fish: fish.configured, google: google.connected ? 'connected' : google.configured ? 'ready' : 'missing', account: google.email }),
    'GET /api/weather': () => weather.get(),
    'GET /api/goals': () => goals.view(),
    'POST /api/goals/add': async req => { const b = await json(req); goals.add(b.text, b.period); return goals.view(); },
    'POST /api/goals/done': async req => { const b = await json(req); goals.setDone(b.id, b.done === true); return goals.view(); },
    'POST /api/goals/delete': async req => { goals.remove((await json(req)).id); return goals.view(); },
    'GET /api/emails': () => google.unread(3),
    'GET /api/events': () => google.events(7),
    'GET /api/history': () => history.data.slice(-100),
    'POST /api/history/clear': () => { history.data = []; history.save(); return {}; },
    'POST /api/stt': async req => ({ text: await groq.transcribe(await body(req, 20e6), req.headers['content-type'] || 'audio/webm') }),
    'POST /api/chat': async req => assistant.chat((await json(req)).text),
    'POST /api/decide': async req => { const b = await json(req); return assistant.decide(b.id, b.approve === true); },
    'POST /api/google/connect': () => ({ url: google.startUrl() }),
    'POST /api/google/disconnect': async () => { await google.disconnect(); return {}; },
  };

  const authorised = req => {
    if (local && !env.JARVIS_PASSWORD) return true;
    const [scheme, value = ''] = (req.headers.authorization || '').split(' ');
    const pass = Buffer.from(value, 'base64').toString('utf8').replace(/^[^:]*:/, '');
    return scheme.toLowerCase() === 'basic' && timingSafeEqual(digest(pass), digest(env.JARVIS_PASSWORD));
  };

  const server = http.createServer(async (req, res) => {
    const send = (status, data, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(type === 'application/json' ? JSON.stringify(data) : data);
    };
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/healthz') return send(200, { ok: true });
      if (!hosts.has(req.headers.host)) return send(421, { error: 'Unknown host. Open ' + publicUrl }); // DNS rebinding
      if (!authorised(req)) { res.setHeader('www-authenticate', 'Basic realm="JARVIS", charset="UTF-8"'); return send(401, { error: 'Password needed.' }); }
      // Other websites can't set this header without a CORS preflight, which is never granted.
      if (req.method === 'POST' && req.headers['x-jarvis'] !== '1') return send(403, { error: 'Forbidden.' });

      if (req.method === 'POST' && url.pathname === '/api/tts') {
        const text = String((await json(req)).text ?? '').trim().slice(0, 1000);
        if (!text) throw new UserError('Nothing to say.');
        const audio = await fish.speak(text);
        res.writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' });
        return await pipeline(Readable.fromWeb(audio), res);
      }
      if (req.method === 'GET' && url.pathname === '/auth/google/callback') {
        let note = 'google-connected';
        try { await google.finish(url.searchParams); } catch (e) { if (!(e instanceof UserError)) throw e; note = 'google-error:' + e.message; }
        res.writeHead(303, { location: '/#' + encodeURIComponent(note) });
        return res.end();
      }
      const route = routes[`${req.method} ${url.pathname}`];
      if (route) return send(200, await route(req));
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(404, { error: 'Not found.' });

      const file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
      const stat = file.startsWith(PUBLIC + path.sep) && fs.statSync(file, { throwIfNoEntry: false });
      if (!stat || !stat.isFile()) return send(404, { error: 'Not found.' });
      const etag = `"${stat.size}-${Math.round(stat.mtimeMs)}"`;
      res.setHeader('cache-control', 'no-cache'); res.setHeader('etag', etag);
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-length': stat.size });
      if (req.method === 'HEAD') return res.end();
      await pipeline(fs.createReadStream(file), res);
    } catch (e) {
      const known = e instanceof UserError;
      if (!known && !res.destroyed) console.error(e);
      if (res.headersSent) res.destroy(); else send(known ? e.status : 500, { error: known ? e.message : 'Something went wrong on the server.' });
    }
  });
  return { server, host, port, publicUrl, status: routes['GET /api/status'] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const envFile = path.join(ROOT, '.env');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
  let app;
  try { app = createApp(process.env); } catch (e) { console.error(e.message); process.exit(1); }
  app.server.listen(app.port, app.host, () => {
    const s = app.status(), mark = ok => ok ? 'ready' : 'missing (see .env.example)';
    console.log(`JARVIS: ${app.publicUrl}\n  Groq:   ${mark(s.groq)}\n  Fish:   ${mark(s.fish)}\n  Google: ${s.google}`);
  });
  app.server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${app.port} is in use. Set PORT in .env.` : e.message); process.exit(1); });
}
