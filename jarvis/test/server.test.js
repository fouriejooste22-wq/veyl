import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { Goals } from '../lib/goals.js';
import { buildMail } from '../lib/google.js';
import { split } from '../public/audio.js';
import { envFor, startMock, toolCall } from './mock.js';

const PORT = 38471, base = `http://localhost:${PORT}`;
let mock, app;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-'));
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events';
const get = p => fetch(base + p);
const post = (p, data = {}, headers = { 'x-jarvis': '1' }) => fetch(base + p, { method: 'POST', headers, body: JSON.stringify(data) });
const sent = p => mock.seen.filter(r => r.path.endsWith(p) && r.method === 'POST');
const raw = (p, headers) => new Promise((ok, no) => http.get({ port: PORT, host: 'localhost', path: p, headers }, r => { r.resume(); ok(r.statusCode); }).on('error', no));

before(async () => {
  mock = await startMock(); mock.state.scope = SCOPE;
  app = createApp(envFor(mock.url, { PORT, DATA_DIR: dir }));
  await new Promise(r => app.server.listen(PORT, 'localhost', r));
});
after(() => { app.server.close(); app.server.closeAllConnections(); mock.close(); });
beforeEach(() => { mock.seen.length = 0; mock.state.chat = []; mock.state.fail = {}; });

async function connect() {
  const { url } = await (await post('/api/google/connect')).json();
  const q = new URL(url).searchParams;
  assert.equal(q.get('redirect_uri'), base + '/auth/google/callback');
  return fetch(`${base}/auth/google/callback?code=x&state=${q.get('state')}`, { redirect: 'manual' });
}

test('rejects cross-site posts, unknown hosts and path traversal; never leaks keys', async () => {
  assert.equal((await post('/api/goals/add', { text: 'x' }, {})).status, 403);
  assert.equal(await raw('/api/history', { host: 'evil.example' }), 421);
  for (const p of ['/..%2f.env.example', '/%2e%2e/server.js', '/../package.json']) assert.equal(await raw(p, {}), 404, p);
  const s = await (await get('/api/status')).json();
  assert.deepEqual(s, { groq: true, fish: true, google: 'ready', account: '' });
});

test('refuses to go online without a password, and enforces it', async () => {
  assert.throws(() => createApp({ HOST: '0.0.0.0', PUBLIC_URL: 'https://x.example', DATA_DIR: dir }), /JARVIS_PASSWORD/);
  const port = PORT + 1, url = `http://localhost:${port}`, a = createApp({ HOST: '0.0.0.0', PORT: port, PUBLIC_URL: url, JARVIS_PASSWORD: 'correct horse battery', DATA_DIR: dir });
  await new Promise(r => a.server.listen(port, r));
  const go = pw => fetch(url + '/api/status', { headers: pw ? { authorization: 'Basic ' + btoa('me:' + pw) } : {} }).then(r => r.status);
  assert.deepEqual([await go(), await go('wrong'), await go('correct horse battery')], [401, 401, 200]);
  a.server.close(); a.server.closeAllConnections();
});

test('speech to text and text to speech reach the right models', async () => {
  const r = await fetch(base + '/api/stt', { method: 'POST', headers: { 'x-jarvis': '1', 'content-type': 'audio/mp4' }, body: 'abc' });
  assert.deepEqual(await r.json(), { text: 'What is my day like?' });
  assert.match(sent('/audio/transcriptions')[0].body, /speech\.m4a/);
  mock.state.fail['/v1/tts'] = [{ status: 402 }];
  const t = await post('/api/tts', { text: 'Hello' });
  assert.equal(t.headers.get('content-type'), 'audio/mpeg');
  assert.ok((await t.arrayBuffer()).byteLength > 1000);
  const [a, b] = sent('/v1/tts');
  assert.deepEqual([a.headers.model, b.headers.model], ['s3-pro', 's3-pro-free']);
  assert.equal(JSON.parse(b.body).reference_id, 'voice1');
});

test('a bad key gives a clear error', async () => {
  mock.state.fail['/chat/completions'] = [{ status: 401 }];
  const r = await post('/api/chat', { text: 'hi' });
  assert.equal(r.status, 502); assert.match((await r.json()).error, /rejected the key/);
});

test('the assistant uses tools and feeds errors back to the model', async () => {
  mock.state.chat = [toolCall('add_goal', { text: 'Read 10 pages', period: 'daily' }), { content: 'Added.' }];
  assert.equal((await (await post('/api/chat', { text: 'add a goal' })).json()).reply, 'Added.');
  assert.ok((await (await get('/api/goals')).json()).goals.some(g => g.text === 'Read 10 pages'));
  mock.state.chat = [toolCall('list_events', {}), { content: 'Not connected.' }];
  await post('/api/chat', { text: 'my day?' });
  assert.match(JSON.parse(sent('/chat/completions').at(-1).body).messages.at(-1).content, /not connected/i);
});

test('Google sign-in checks state and permissions', async () => {
  assert.match((await fetch(base + '/auth/google/callback?code=x&state=forged', { redirect: 'manual' })).headers.get('location'), /google-error/);
  mock.state.scope = SCOPE.split(' ')[0];
  assert.match((await connect()).headers.get('location'), /google-error/);
  mock.state.scope = SCOPE;
  assert.match((await connect()).headers.get('location'), /google-connected/);
  const m = await (await get('/api/emails')).json();
  assert.equal(m.unread, 7); assert.equal(m.emails[0].from, 'Coach Naidoo'); assert.equal(m.account, 'me@example.com');
});

test('email is only sent after approval, once, exactly as shown', async () => {
  const ask = async () => { mock.state.chat = [toolCall('send_email', { to: 'coach@example.com', subject: 'Hi\r\nBcc: x@evil.example', body: 'See you — 4pm' })]; return (await post('/api/chat', { text: 'email coach' })).json(); };
  let { pending } = await ask();
  assert.equal(sent('/messages/send').length, 0);
  assert.deepEqual(pending.details[0], ['To', 'coach@example.com']);
  await post('/api/decide', { id: pending.id, approve: false });
  assert.equal((await post('/api/decide', { id: pending.id, approve: true })).status, 409);
  assert.equal(sent('/messages/send').length, 0);
  ({ pending } = await ask());
  const r = await Promise.all([1, 2].map(() => post('/api/decide', { id: pending.id, approve: true })));
  assert.deepEqual(r.map(x => x.status).sort(), [200, 409]);
  assert.equal(sent('/messages/send').length, 1);
  const mail = Buffer.from(JSON.parse(sent('/messages/send')[0].body).raw, 'base64url').toString();
  assert.doesNotMatch(mail, /^Bcc/m);
  assert.equal(Buffer.from(mail.split('\r\n\r\n')[1], 'base64').toString(), 'See you — 4pm');
  assert.throws(() => buildMail({ to: 'a@b.co\r\nBcc: c@d.co', subject: '', body: '' }));
});

test('calendar events need approval and get the right end time', async () => {
  mock.state.chat = [toolCall('create_event', { title: 'Nets', start: '2026-12-31T23:30', minutes: 60 })];
  const { pending } = await (await post('/api/chat', { text: 'book nets' })).json();
  assert.equal(sent('/events').length, 0);
  await post('/api/decide', { id: pending.id, approve: true });
  assert.equal(JSON.parse(sent('/events')[0].body).end.dateTime, '2027-01-01T00:30:00');
});

test('goals reset per period and the streak counts days', () => {
  let day = '2026-12-26'; // Saturday
  const store = { data: { goals: [], activeDays: ['2026-12-24', '2026-12-25'] }, save() {} }, g = new Goals(store, () => day);
  const d = g.add('d', 'daily'), w = g.add('w', 'weekly'), m = g.add('m', 'monthly');
  assert.equal(g.streak(), 2);
  for (const x of [d, w, m]) g.setDone(x.id, true);
  assert.equal(g.streak(), 3);
  const done = () => g.view().goals.map(x => x.done);
  day = '2026-12-27'; assert.deepEqual(done(), [false, true, true]);
  day = '2026-12-28'; assert.deepEqual(done(), [false, false, true]); assert.equal(g.streak(), 0);
  day = '2027-01-01'; assert.deepEqual(done(), [false, false, false]);
});

test('speech is split without losing words', () => {
  const text = 'Good evening. It is 21.6 degrees! ' + 'A long sentence goes here. '.repeat(20) + 'No full stop';
  assert.equal(split(text).join(' ').replace(/\s+/g, ' '), text);
  assert.deepEqual(split('...'), []);
});
