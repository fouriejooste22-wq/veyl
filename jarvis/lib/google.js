import { createHash, randomBytes } from 'node:crypto';
import { UserError, TZ, call, today, addDays } from './util.js';

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/calendar.events'];
const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const header = (m, n) => m.payload?.headers?.find(h => h.name.toLowerCase() === n)?.value || '';
const oneLine = s => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();
const senderName = f => (f.match(/^\s*"?([^"<]+?)"?\s*</)?.[1] || f.replace(/[<>]/g, '')).trim();

export function validAddress(to) {
  to = String(to ?? '').trim();
  if (!/^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(to)) throw new UserError(`"${to}" is not a valid email address.`);
  return to;
}

export function buildMail({ to, subject, body }) {
  return Buffer.from([
    `To: ${validAddress(to)}`, `Subject: =?UTF-8?B?${b64(oneLine(subject))}?=`, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    b64(String(body ?? '')).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n')).toString('base64url');
}

export function bodyText(payload) {
  const parts = [], walk = p => { if (!p) return; parts.push(p); (p.parts || []).forEach(walk); };
  walk(payload);
  const read = type => { const p = parts.find(p => p.mimeType === type && p.body?.data); return p && Buffer.from(p.body.data, 'base64url').toString('utf8'); };
  const plain = read('text/plain');
  if (plain) return plain;
  return (read('text/html') || '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

export class Google {
  constructor(env, store, publicUrl) {
    this.id = env.GOOGLE_CLIENT_ID; this.secret = env.GOOGLE_CLIENT_SECRET;
    this.store = store; this.redirect = `${publicUrl}/auth/google/callback`;
    this.api = env.GOOGLE_BASE_URL || ''; // tests only
  }
  get configured() { return !!(this.id && this.secret); }
  /** Sign-in data, read once per request. */
  session() { return this.loaded ||= this.store.read('google'); }
  async connected() { return this.configured && !!(await this.session()).refresh_token; }
  async status() { return { google: await this.connected() ? 'connected' : this.configured ? 'ready' : 'missing', account: (await this.session()).email || '' }; }
  async need() { if (!await this.connected()) throw new UserError('Google is not connected. Connect it in Settings.', 409); }

  async startUrl() {
    if (!this.configured) throw new UserError('Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to your settings first. The README has the steps.');
    const verifier = randomBytes(32).toString('base64url'), state = randomBytes(24).toString('base64url');
    await this.store.update('flow', f => { Object.assign(f, { verifier, state, at: Date.now() }); });
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: this.id, redirect_uri: this.redirect, response_type: 'code', scope: SCOPES.join(' '), state,
      access_type: 'offline', prompt: 'consent', code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
  }

  async finish(query) {
    const flow = await this.store.update('flow', f => {
      const { ...copy } = f;
      if (!f.state || query.get('state') !== f.state || Date.now() - f.at > 10 * 60e3) throw new UserError('That Google sign-in expired. Start again from Settings.');
      delete f.state; delete f.verifier; // works once
      return copy;
    });
    if (query.get('error')) throw new UserError('Google sign-in was cancelled.');
    const t = await this.token({ grant_type: 'authorization_code', code: query.get('code') || '', redirect_uri: this.redirect, code_verifier: flow.verifier });
    const granted = (t.scope || '').split(' ');
    if (SCOPES.slice(2).some(s => !granted.includes(s))) throw new UserError('Google access was only partly granted. Connect again and tick every box.');
    let email = '';
    try { email = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url')).email; } catch { /* only used for links */ }
    await this.save({ refresh_token: t.refresh_token, access_token: t.access_token, expires: Date.now() + t.expires_in * 1000, email });
  }

  async token(params) {
    const r = await call('Google', (this.api || 'https://oauth2.googleapis.com') + '/token', {
      method: 'POST', body: new URLSearchParams({ client_id: this.id, client_secret: this.secret, ...params }),
    }, 15000);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === 'invalid_grant' && params.grant_type === 'refresh_token') await this.save({});
      throw new UserError(j.error === 'invalid_grant' ? 'Your Google sign-in expired. Connect again in Settings.' : `Google sign-in failed (${j.error || r.status}).`, 502);
    }
    return j;
  }

  async save(session) {
    this.loaded = Promise.resolve(session);
    await this.store.update('google', d => { for (const k in d) delete d[k]; Object.assign(d, session); });
  }

  async disconnect() {
    const token = (await this.session()).refresh_token;
    await this.save({});
    if (token) await call('Google', (this.api || 'https://oauth2.googleapis.com') + '/revoke', { method: 'POST', body: new URLSearchParams({ token }) }, 10000).catch(() => {});
  }

  /** A valid access token. Parallel calls share one refresh. */
  access() {
    return this.pass ||= (async () => {
      const d = await this.session();
      if (Date.now() < d.expires - 60e3) return d.access_token;
      const t = await this.token({ grant_type: 'refresh_token', refresh_token: d.refresh_token });
      await this.save({ ...d, access_token: t.access_token, expires: Date.now() + t.expires_in * 1000 });
      return t.access_token;
    })();
  }

  async req(url, opts = {}) {
    await this.need();
    const token = await this.access();
    const r = await call('Google', url, { ...opts, headers: { ...opts.headers, authorization: `Bearer ${token}` } }, 15000);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new UserError(`Google said: ${j.error?.message || r.status}`, 502);
    return j;
  }
  gmail(p, opts) { return this.req((this.api || 'https://gmail.googleapis.com') + '/gmail/v1/users/me/' + p, opts); }
  calendar(p, opts) { return this.req((this.api || 'https://www.googleapis.com') + '/calendar/v3/calendars/primary/' + p, opts); }

  async unread(max = 3, query = '') {
    const q = new URLSearchParams({ maxResults: String(max), q: query || 'in:inbox is:unread' });
    const [label, list] = await Promise.all([this.gmail('labels/INBOX'), this.gmail('messages?' + q)]);
    const emails = await Promise.all((list.messages || []).map(async ({ id }) => {
      const m = await this.gmail(`messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`);
      return { id, threadId: m.threadId, from: senderName(header(m, 'from')), subject: header(m, 'subject') || '(no subject)', at: Number(m.internalDate) };
    }));
    return { unread: label.messagesUnread || 0, emails, account: (await this.session()).email || '' };
  }
  async read(id) {
    const m = await this.gmail(`messages/${encodeURIComponent(id)}?format=full`);
    return { from: header(m, 'from'), subject: header(m, 'subject'), date: header(m, 'date'), body: bodyText(m.payload).slice(0, 4000) };
  }
  send(mail) { return this.gmail('messages/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ raw: buildMail(mail) }) }); }

  async events(days = 7) {
    const from = today(), q = new URLSearchParams({
      timeMin: new Date().toISOString(), timeMax: addDays(from, Math.min(Math.max(days, 1), 60)) + 'T00:00:00+02:00',
      singleEvents: 'true', orderBy: 'startTime', maxResults: '30', timeZone: TZ,
    });
    const j = await this.calendar('events?' + q);
    return (j.items || []).map(e => ({ title: e.summary || '(no title)', start: e.start.dateTime || e.start.date, end: e.end?.dateTime || e.end?.date, allDay: !e.start.dateTime, location: e.location || '' }));
  }
  addEvent({ title, start, minutes }) {
    const end = new Date(Date.parse(start + ':00Z') + minutes * 60e3).toISOString().slice(0, 19);
    return this.calendar('events', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ summary: title, start: { dateTime: start + ':00', timeZone: TZ }, end: { dateTime: end, timeZone: TZ } }) });
  }
}
