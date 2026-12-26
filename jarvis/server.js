// Runs JARVIS on your own computer or any Node host. Netlify uses netlify/functions/api.mjs instead.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createHandler, PASSWORD_RULE } from './lib/handler.js';
import { FileStore } from './lib/store.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const LOOPBACK = ['127.0.0.1', 'localhost', '::1'];

export function createApp(env) {
  const port = Number(env.PORT || 3000), host = env.HOST || '127.0.0.1', local = LOOPBACK.includes(host);
  if (!local && !(env.JARVIS_PASSWORD?.trim().length >= 12)) throw new Error(PASSWORD_RULE);
  if (!local && !env.PUBLIC_URL) throw new Error('Set PUBLIC_URL to the address people open, such as https://jarvis.example.com');
  const publicUrl = (env.PUBLIC_URL || `http://localhost:${port}`).trim().replace(/\/+$/, '');
  const hosts = new Set([new URL(publicUrl).host]);
  if (local) for (const h of ['localhost', '127.0.0.1', '[::1]']) hosts.add(`${h}:${port}`);
  const handle = createHandler(env, new FileStore(env.DATA_DIR || path.join(ROOT, 'data')), { publicUrl, needPassword: !local });

  const server = http.createServer(async (req, res) => {
    const text = (status, message) => { res.writeHead(status, { 'content-type': 'text/plain' }); res.end(message); };
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const { pathname } = new URL(req.url, 'http://x');
      if (pathname === '/healthz') return text(200, 'ok');
      if (!hosts.has(req.headers.host)) return text(421, 'Unknown host. Open ' + publicUrl); // DNS rebinding

      if (/^\/(api|auth)\//.test(pathname)) {
        const hasBody = !['GET', 'HEAD'].includes(req.method);
        const r = await handle(new Request(publicUrl + req.url, { method: req.method, headers: Object.entries(req.headers).map(([k, v]) => [k, String(v)]), ...(hasBody && { body: Readable.toWeb(req), duplex: 'half' }) }));
        res.writeHead(r.status, Object.fromEntries(r.headers));
        if (!r.body) return res.end();
        return await pipeline(Readable.fromWeb(r.body), res);
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') return text(405, 'Not allowed.');
      const file = path.normalize(path.join(PUBLIC, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
      const stat = file.startsWith(PUBLIC + path.sep) && fs.statSync(file, { throwIfNoEntry: false });
      if (!stat || !stat.isFile()) return text(404, 'Not found.');
      const etag = `"${stat.size}-${Math.round(stat.mtimeMs)}"`;
      res.setHeader('cache-control', 'no-cache'); res.setHeader('etag', etag);
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-length': stat.size });
      if (req.method === 'HEAD') return res.end();
      await pipeline(fs.createReadStream(file), res);
    } catch (e) {
      if (!res.destroyed) console.error(e);
      if (res.headersSent) res.destroy(); else text(500, 'Something went wrong on the server.');
    }
  });
  return { server, host, port, publicUrl };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const envFile = path.join(ROOT, '.env');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
  const env = process.env;
  let app;
  try { app = createApp(env); } catch (e) { console.error(e.message); process.exit(1); }
  app.server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${app.port} is in use. Set PORT in .env.` : e.message); process.exit(1); });
  app.server.listen(app.port, app.host, () => {
    const mark = (...keys) => keys.every(k => env[k]?.trim()) ? 'ready' : 'missing (see .env.example)';
    console.log(`JARVIS: ${app.publicUrl}\n  Groq:   ${mark('GROQ_API_KEY')}\n  Fish:   ${mark('FISH_API_KEY', 'FISH_MODEL_ID')}\n  Google: ${mark('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET')}`);
  });
}
