import { UserError } from './util.js';
import { Goals } from './goals.js';
import { Weather } from './weather.js';
import { Google } from './google.js';
import { Fish, Groq } from './voice.js';
import { Assistant } from './assistant.js';
import { Auth } from './auth.js';

export const PASSWORD_RULE = 'Set JARVIS_PASSWORD to at least 12 characters. Without it anyone could use your keys and read your email.';

/** The whole API as one Request -> Response function, so it runs in Node and on Netlify alike. */
export function createHandler(source, store, { publicUrl, needPassword }) {
  // Pasted keys often carry a stray space or line break
  const env = Object.fromEntries(Object.entries(source).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
  const password = env.JARVIS_PASSWORD || '', locked = needPassword && password.length < 12;
  const auth = password && !locked ? new Auth(password, store, publicUrl.startsWith('https:')) : null;
  const groq = new Groq(env), fish = new Fish(env), weather = new Weather(env), goals = new Goals(store);

  const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
  const bytes = async (req, max) => {
    const parts = []; let n = 0;
    for await (const c of req.body || []) { if ((n += c.length) > max) throw new UserError('That is too large.', 413); parts.push(c); }
    return Buffer.concat(parts);
  };
  const body = async req => {
    const raw = await bytes(req, 64e3);
    try { return JSON.parse(raw) ?? {}; } catch { throw new UserError('Bad request.'); }
  };

  const routes = {
    'GET /api/status': async (req, { google }) => ({ groq: !!groq.key, fish: fish.configured, ...await google.status() }),
    'GET /api/weather': () => weather.get(),
    'GET /api/goals': () => goals.view(),
    'POST /api/goals/add': async req => { const b = await body(req); await goals.add(b.text, b.period); return goals.view(); },
    'POST /api/goals/done': async req => { const b = await body(req); await goals.setDone(b.id, b.done === true); return goals.view(); },
    'POST /api/goals/delete': async req => { await goals.remove((await body(req)).id); return goals.view(); },
    'GET /api/emails': (req, { google }) => google.unread(3),
    'GET /api/events': (req, { google }) => google.events(7),
    'GET /api/history': async () => (await store.read('history')).slice(-100),
    'POST /api/history/clear': async () => { await store.update('history', h => { h.length = 0; }); return {}; },
    'POST /api/stt': async req => ({ text: await groq.transcribe(await bytes(req, 20e6), req.headers.get('content-type') || 'audio/webm') }),
    'POST /api/tts': async req => {
      const text = String((await body(req)).text ?? '').trim().slice(0, 1000);
      if (!text) throw new UserError('Nothing to say.');
      return new Response(await fish.speak(text), { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' } });
    },
    'POST /api/chat': async (req, { assistant }) => assistant.chat((await body(req)).text),
    'POST /api/decide': async (req, { assistant }) => { const b = await body(req); return assistant.decide(b.id, b.approve === true); },
    'POST /api/google/connect': async (req, { google }) => ({ url: await google.startUrl() }),
    'POST /api/google/disconnect': async (req, { google }) => { await google.disconnect(); return {}; },
  };

  return async req => {
    try {
      const url = new URL(req.url), post = req.method === 'POST';
      // Other websites can't set this header without a CORS preflight, which is never granted.
      if (post && req.headers.get('x-jarvis') !== '1') return json({ error: 'Forbidden.' }, 403);

      if (post && url.pathname === '/api/login') {
        if (locked) return json({ error: PASSWORD_RULE }, 503);
        const cookie = auth && await auth.login((await body(req)).password);
        return json({}, 200, cookie ? { 'set-cookie': cookie } : {});
      }
      const google = new Google(env, store, publicUrl); // one per request, so sign-in state is always fresh
      if (req.method === 'GET' && url.pathname === '/auth/google/callback' && !locked) {
        // Protected by a one-time state value; phones may open this page without the login cookie.
        let note = 'google-connected';
        try { await google.finish(url.searchParams); } catch (e) { if (!(e instanceof UserError)) throw e; note = 'google-error:' + e.message; }
        return new Response(null, { status: 303, headers: { location: '/#' + encodeURIComponent(note), 'cache-control': 'no-store' } });
      }
      if (locked || auth && !auth.ok(req.headers.get('cookie'))) return json({ error: 'Password needed.' }, 401);

      const route = routes[`${req.method} ${url.pathname}`];
      if (!route) return json({ error: 'Not found.' }, 404);
      const out = await route(req, { google, assistant: new Assistant({ groq, goals, weather, google, store }) });
      return out instanceof Response ? out : json(out);
    } catch (e) {
      if (e instanceof UserError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong on the server.' }, 500);
    }
  };
}
