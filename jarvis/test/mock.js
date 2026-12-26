// Stand-in for Groq, Fish Audio, Open-Meteo and Google, so tests need no keys or network.
import http from 'node:http';

function wav(seconds = 1.6, rate = 16000) {
  const n = seconds * rate, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate, env = .5 + .5 * Math.sin(t * 22);
    b.writeInt16LE((Math.sin(t * 900) + .7 * Math.sin(t * 3100) + .5 * Math.sin(t * 9000) + .4 * Math.sin(t * 17000)) * 7000 * env, 44 + i * 2);
  }
  return b;
}
const enc = s => Buffer.from(s).toString('base64url');

export async function startMock() {
  const seen = [], state = { chat: [], fail: {} };
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const url = new URL(req.url, 'http://x'), body = Buffer.concat(chunks).toString('utf8');
    seen.push({ method: req.method, path: url.pathname, query: url.searchParams, headers: req.headers, body });
    const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const p = url.pathname, f = state.fail[p];
    if (f?.length) { const x = f.shift(); return json(x.body || {}, x.status); }
    if (p === '/audio/transcriptions') return json({ text: ' What is my day like? ' });
    if (p === '/chat/completions') return setTimeout(() => json({ choices: [{ message: state.chat.shift() || { content: 'You have cricket at four, and one unread email worth a look. The rest can wait until tomorrow morning.' } }] }), state.delay || 0);
    if (p === '/v1/tts') { res.writeHead(200, { 'content-type': 'audio/mpeg' }); return res.end(wav()); }
    if (p === '/v1/forecast') return json({
      current: { temperature_2m: 21.6, relative_humidity_2m: 64, weather_code: 2, wind_speed_10m: 22.4, wind_direction_10m: 160, is_day: 1 },
      daily: { time: ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'], weather_code: [2, 0, 61, 95, 3], temperature_2m_max: [26, 28, 22, 21, 23], temperature_2m_min: [17, 18, 16, 15, 15], precipitation_probability_max: [5, 0, 80, 90, 20] },
    });
    if (p === '/token') return json({ access_token: 'AT', expires_in: 3600, refresh_token: 'RT', id_token: `x.${enc(JSON.stringify({ email: 'me@example.com' }))}.y`, scope: state.scope });
    if (p === '/revoke') return json({});
    if (p.endsWith('/labels/INBOX')) return json({ messagesUnread: 7 });
    if (p.endsWith('/messages/send')) return json({ id: 'sent' });
    if (p.endsWith('/messages')) return json({ messages: ['a', 'b', 'c'].map(id => ({ id })) });
    const m = p.match(/messages\/(\w)$/);
    if (m) return json({ threadId: 't' + m[1], internalDate: String(Date.now() - 36e5 * m[1].charCodeAt(0) % 3e7), payload: { mimeType: 'multipart/alternative',
      headers: [{ name: 'From', value: { a: '"Coach Naidoo" <coach@example.com>', b: 'YouTube <no-reply@example.com>', c: 'school@example.com' }[m[1]] }, { name: 'Subject', value: { a: 'Practice moved to 4pm on Tuesday, please confirm you can make it', b: 'New comment <b>on</b> your video', c: 'Term dates' }[m[1]] }],
      parts: [{ mimeType: 'text/plain', body: { data: enc('Hello from the email body') } }] } });
    if (p.endsWith('/events')) return json(req.method === 'POST' ? { id: 'ev' } : { items: [{ summary: 'Cricket', start: { dateTime: '2026-12-29T16:00:00+02:00' }, end: { dateTime: '2026-12-29T18:00:00+02:00' } }] });
    json({ error: 'no mock for ' + p }, 404);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, state, close: () => server.close() };
}
export const toolCall = (name, args) => ({ content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
export const envFor = (url, extra) => ({
  GROQ_API_KEY: 'g', FISH_API_KEY: 'f', FISH_MODEL_ID: 'voice1', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret',
  GROQ_BASE_URL: url, FISH_BASE_URL: url, WEATHER_BASE_URL: url, GOOGLE_BASE_URL: url, ...extra,
});
