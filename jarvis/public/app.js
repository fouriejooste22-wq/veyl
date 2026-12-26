import { FX } from './fx.js';
import { Sound } from './audio.js';
import { envelope, icon, tick } from './icons.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const TZ = 'Africa/Johannesburg';
const bind = (name, value, html) => $$(`[data-bind="${name}"]`).forEach(e => { if (html) e.innerHTML = value; else if (e.textContent !== value) e.textContent = value; });
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const saved = (k, v) => { try { if (v !== undefined) localStorage.setItem('jarvis.' + k, v); return localStorage.getItem('jarvis.' + k); } catch { return null; } };

const sound = new Sound();
sound.muted = saved('muted') === '1';
let handsFree = saved('handsfree') === '1';
let status = {}, goals = { goals: [], progress: {}, streak: 0 }, mail = null, weather = null, pending = null;
let fx, activity = 'idle', online = true, failed = false, booting = true, turn = 0, errorTimer;

/* ---------- server ---------- */
async function api(path, data, opts = {}) {
  let r;
  try {
    r = await fetch(path, data === undefined ? { signal: opts.signal } : {
      method: 'POST', signal: opts.signal,
      headers: { 'x-jarvis': '1', 'content-type': data instanceof Blob ? data.type : 'application/json' },
      body: data instanceof Blob ? data : JSON.stringify(data),
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    setOnline(false);
    throw new Error('No connection to the JARVIS server.');
  }
  if (r.status === 401) { location.replace('/login.html' + location.hash); throw new Error('Please log in again.'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Server error ${r.status}`);
  return opts.raw ? r.arrayBuffer() : r.json();
}

/* ---------- state ---------- */
const LABEL = { idle: 'TAP TO SPEAK', listening: 'LISTENING', thinking: 'THINKING', speaking: 'TAP TO STOP', approval: 'TAP TO SPEAK', error: 'TRY AGAIN', offline: 'OFFLINE' };
function render() {
  if (booting) return;
  const state = !online ? 'offline' : activity !== 'idle' ? activity : failed ? 'error' : pending ? 'approval' : 'idle';
  document.body.dataset.state = state;
  fx.set(state);
  bind('speak', LABEL[state]);
  const mic = { listening: 'Stop listening and send', thinking: 'Cancel', speaking: 'Stop speaking' }[state] || 'Tap to speak';
  $$('[data-mic]').forEach(b => { b.setAttribute('aria-label', mic); b.disabled = !online; });
  $$('[data-act=stop]').forEach(b => { b.disabled = activity === 'idle'; });
  $$('[data-act=mute]').forEach(b => { b.setAttribute('aria-pressed', sound.muted); b.textContent = sound.muted ? 'Voice muted' : 'Mute voice'; });
  const missing = !status.groq || !status.fish;
  $('.status').dataset.level = !online ? 'off' : missing ? 'warn' : 'ok';
  bind('status', !online ? 'OFFLINE' : missing ? 'SETUP NEEDED' : 'SYSTEM ONLINE');
}
function setActivity(a) { activity = a; if (a !== 'idle') failed = false; render(); }
function setOnline(v) {
  if (v === online) return;
  online = v;
  if (v) { hideToast(); refresh(); } else stopAll();
  render();
}
function fail(message) {
  failed = true; activity = 'idle'; render(); toast(message);
  clearTimeout(errorTimer); errorTimer = setTimeout(() => { failed = false; render(); }, 8000);
}
let toastTimer;
function toast(message) { const t = $('#toast'); t.textContent = message; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 8000); }
function hideToast() { $('#toast').hidden = true; }

/* ---------- conversation ---------- */
let abort;
function stopAll() { turn++; abort?.abort(); sound.cancel(); sound.hush(); activity = 'idle'; render(); }

const say = (text, my) => sound.speak(text, t => api('/api/tts', { text: t }, { raw: true, signal: abort.signal }), at => {
  if (my !== turn) return;
  setActivity('speaking');
  $$('.reply').forEach(e => e.scrollTo({ top: e.scrollHeight * at, behavior: 'smooth' })); // long replies follow the voice
});

async function reply(text, my, thenListen = handsFree) {
  bind('reply', text);
  $$('.reply').forEach(e => { e.scrollTop = 0; });
  if (status.fish && !sound.muted) {
    setActivity('thinking');
    await say(text, my);
  }
  if (my !== turn) return;
  setActivity('idle');
  if (thenListen && !pending) listen();
}
/** Run one turn. A newer turn or Stop makes the older one end silently. */
async function run(work) {
  stopAll(); sound.unlock(); hideToast();
  const my = turn; abort = new AbortController();
  try { await work(my, abort.signal); } catch (e) { if (my === turn && e.name !== 'AbortError') fail(e.message); }
}
const ask = text => run((my, signal) => answer(text, my, signal, false));
async function answer(text, my, signal, voice) {
  bind('you', text); bind('reply', ''); setPending(null); setActivity('thinking');
  const r = await api('/api/chat', { text }, { signal });
  if (my !== turn) return;
  setPending(r.pending || null);
  loadGoals();
  await reply(r.reply, my, voice && handsFree);
}
function listen() {
  if (!status.groq) return fail('Add GROQ_API_KEY to your settings.');
  return run(async (my, signal) => {
    setActivity('listening');
    const clip = await sound.listen();
    if (my !== turn) return;
    if (!clip) return setActivity('idle');
    setActivity('thinking');
    const { text } = await api('/api/stt', clip, { signal });
    if (my !== turn) return;
    if (!text) { bind('reply', 'I didn\'t catch that.'); return setActivity('idle'); }
    await answer(text, my, signal, true);
  });
}
function setPending(p) {
  pending = p; const card = $('#approval'), was = card.hidden;
  card.hidden = !p;
  if (p) {
    $('#ap-title').textContent = p.title;
    $('#ap-body').replaceChildren(...p.details.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
    if (was) $('[data-act=deny]').focus();
  }
  render();
}
const decide = approve => {
  const id = pending?.id; if (!id) return;
  return run(async my => {
    setPending(null); setActivity('thinking');
    const r = await api('/api/decide', { id, approve }); // not abortable: it may already have happened
    if (r.reply && my === turn) await reply(r.reply, my);
    loadGoals();
  });
};

/* ---------- live panels ---------- */
function clock() {
  const now = new Date(), t = now.toLocaleTimeString('en-GB', { timeZone: TZ, hour12: false });
  $$('.clock b').forEach((b, i) => { if (b.textContent !== t[i]) b.textContent = t[i]; });
  const d = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).formatToParts(now).map(p => [p.type, p.value]));
  bind('date', `${d.weekday}, ${d.day} ${d.month.slice(0, 3)} ${d.year}`.toUpperCase());
  setTimeout(clock, 1000 - now.getMilliseconds() + 5);
}
async function loadWeather() {
  try { weather = await api('/api/weather'); } catch { if (!weather) { bind('cond', 'Unavailable'); bind('temp', '–'); bind('dockWeather', 'Weather unavailable'); } return; }
  const w = weather;
  bind('wicon', icon(w.icon, w.day), true); bind('temp', `${w.temp}°C`); bind('cond', w.text);
  bind('wind', `Wind: ${w.wind}`); bind('humidity', `Humidity: ${w.humidity}%`); bind('rain', `Rain: ${w.rain}%`);
  bind('dockWeather', `${w.temp}°C ${w.text}`);
  $$('[data-day]').forEach((e, i) => { const d = w.days[i]; e.innerHTML = d ? `<span>${d.name}</span>${icon(d.icon)}<span>${d.max}°/${d.min}°</span>` : ''; });
}
function showGoals(v) {
  goals = v;
  $$('[data-goal]').forEach((e, i) => {
    const g = v.goals[i]; e.classList.toggle('done', !!g?.done); e.replaceChildren();
    if (g) { const box = el('i'); if (g.done) box.innerHTML = tick; e.append(box, el('span', { textContent: i === 3 && v.goals.length > 4 ? `${g.text}  +${v.goals.length - 4} more` : g.text })); }
    else if (!i) e.append(el('span', { textContent: 'No goals yet. Tap “Add a new goal”.' }));
  });
  $$('[data-act=tick]').forEach((b, i) => { const g = v.goals[i]; b.hidden = !g; if (g) { b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', g.done); b.setAttribute('aria-label', g.text); } });
  $$('[data-ring]').forEach(e => { const p = v.progress[e.dataset.ring]; e.querySelector('b').textContent = p == null ? '–' : p + '%'; e.querySelector('.v').style.strokeDasharray = `${p || 0} 100`; e.querySelector('.v').style.opacity = p ? 1 : 0; });
  bind('streakN', `${v.streak} Day`); bind('streakT', 'Streak!');
  if ($('#sheet').open && $('#sheet').dataset.kind === 'goals') sheets.goals();
}
const loadGoals = () => api('/api/goals').then(showGoals, () => {});
const changeGoal = (what, data) => api('/api/goals/' + what, data).then(showGoals, e => toast(e.message));

const time = at => { const f = o => new Date(at).toLocaleString('en-GB', { timeZone: TZ, ...o }); const day = { day: '2-digit', month: 'short' }; return f(day) === new Date().toLocaleString('en-GB', { timeZone: TZ, ...day }) ? f({ hour: '2-digit', minute: '2-digit' }) : f(day); };
function showMail(text) {
  const rows = mail?.emails || [];
  bind('badge', mail?.unread ? (mail.unread > 99 ? '99+' : String(mail.unread)) : '');
  bind('unread', mail ? `${mail.unread} Unread Email${mail.unread === 1 ? '' : 's'}` : text);
  bind('dockMail', mail ? `${mail.unread} unread` : text);
  $$('[data-mail]').forEach((e, i) => {
    const m = rows[i]; e.replaceChildren();
    if (m) { e.innerHTML = envelope; e.append(el('b', { textContent: m.from }), el('span', { textContent: '– ' + m.subject }), el('time', { textContent: time(m.at) })); }
    else if (!i) e.append(el('span', { textContent: mail ? 'Inbox clear.' : text === 'Not Connected' ? 'Connect Google in Settings to see your email.' : '' }));
  });
  $$('[data-act=mail]').forEach((b, i) => { const m = rows[i]; b.hidden = !m; if (m) b.setAttribute('aria-label', `Open email from ${m.from}: ${m.subject}`); });
}
async function loadMail() {
  if (status.google !== 'connected') { mail = null; return showMail('Not Connected'); }
  try { mail = await api('/api/emails'); showMail(); } catch { if (!mail) showMail('Unavailable'); }
}
async function loadStatus() {
  try { status = await api('/api/status'); setOnline(navigator.onLine); render(); return true; } catch { return false; }
}
async function refresh() { if (await loadStatus()) await Promise.all([loadGoals(), loadWeather(), loadMail()]); }

const gmailUrl = m => 'https://mail.google.com/mail/' + (mail?.account ? `?authuser=${encodeURIComponent(mail.account)}` : '') + (m ? `#all/${m.threadId}` : '#inbox');
const open = url => window.open(url, '_blank', 'noopener');

/* ---------- sheets ---------- */
function sheet(kind, title, ...body) {
  const s = $('#sheet'); s.dataset.kind = kind; $('#sheet-title').textContent = title; $('#sheet-body').replaceChildren(...body);
  if (!s.open) s.showModal();
}
const muted = t => el('p', { className: 'muted', textContent: t });
const button = (text, onclick) => el('button', { type: 'button', className: 'sbtn', textContent: text, onclick });
const toggle = (text, checked, onchange) => el('div', { className: 'item' }, el('label', {}, el('input', { type: 'checkbox', checked, onchange: e => onchange(e.target.checked) }), text));

const sheets = {
  goals(focus) {
    const old = $('#sheet').dataset.kind === 'goals' && $('#sheet').open ? $('.new input') : null;
    const text = el('input', { placeholder: 'New goal', maxLength: 120, required: true, value: old?.value || '' }); text.setAttribute('aria-label', 'New goal');
    const period = el('select', {}, ...['daily', 'weekly', 'monthly'].map(p => el('option', { value: p, textContent: p[0].toUpperCase() + p.slice(1) }))); period.setAttribute('aria-label', 'Repeats');
    const form = el('form', { className: 'new', onsubmit: async e => { e.preventDefault(); const t = text.value; text.value = ''; await changeGoal('add', { text: t, period: period.value }); $('.new input')?.focus(); } }, text, period, el('button', { className: 'sbtn', textContent: 'Add' }));
    sheet('goals', 'Goals', form, ...goals.goals.map(g => {
      const del = el('button', { type: 'button', className: 'del', textContent: '✕', onclick: () => { if (del.dataset.sure) changeGoal('delete', { id: g.id }); else { del.dataset.sure = 1; del.textContent = 'Delete?'; } } });
      del.setAttribute('aria-label', `Delete ${g.text}`);
      return el('div', { className: 'item' }, el('label', {}, el('input', { type: 'checkbox', checked: g.done, onchange: e => changeGoal('done', { id: g.id, done: e.target.checked }) }), g.text), el('small', { textContent: g.period }), del);
    }), muted('Daily, weekly and monthly goals reset at the start of each period. Your streak counts days with at least one goal completed.'));
    if (focus) text.focus();
  },
  async schedule() {
    if (status.google !== 'connected') return sheet('schedule', 'Schedule', muted('Connect Google to see your calendar.'), button('Open settings', () => sheets.settings()));
    sheet('schedule', 'Next 7 days', muted('Loading…'));
    let list; try { list = await api('/api/events'); } catch (e) { list = null; if ($('#sheet').dataset.kind === 'schedule') $('#sheet-body').replaceChildren(muted(e.message)); }
    if (!list || $('#sheet').dataset.kind !== 'schedule') return;
    const when = e => new Date(e.start + (e.allDay ? 'T12:00:00+02:00' : '')).toLocaleString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', ...(e.allDay ? {} : { hour: '2-digit', minute: '2-digit' }) });
    $('#sheet-body').replaceChildren(...(list.length ? list.map(e => el('div', { className: 'item' }, el('span', { textContent: e.title + (e.location ? ` (${e.location})` : '') }), el('small', { textContent: when(e) }))) : [muted('Nothing planned in the next 7 days.')]));
  },
  async history() {
    sheet('history', 'Conversation', muted('Loading…'));
    let list; try { list = await api('/api/history'); } catch (e) { return $('#sheet-body').replaceChildren(muted(e.message)); }
    if ($('#sheet').dataset.kind !== 'history') return;
    $('#sheet-body').replaceChildren(...(list.length ? [...list.map(m => el('div', { className: `msg ${m.role}`, textContent: m.content })), button('Clear conversation', async () => { try { await api('/api/history/clear', {}); bind('you', ''); sheets.history(); } catch (e) { toast(e.message); } })] : [muted('Nothing yet.')]));
    $('#sheet-body').scrollTop = 1e9;
  },
  menu() {
    sheet('menu', 'Menu', button('Goals', () => sheets.goals()), button('Schedule', () => sheets.schedule()), button('Conversation history', () => sheets.history()), button('Settings', () => sheets.settings()),
      ...(document.documentElement.requestFullscreen ? [button('Full screen', () => { $('#sheet').close(); document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); })] : []));
  },
  settings() {
    const row = (name, state) => el('div', { className: 'item' }, el('span', { textContent: name }), el('small', { textContent: state }));
    const g = { connected: `Connected${status.account ? ': ' + status.account : ''}`, ready: 'Not connected', missing: 'Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET' }[status.google] || 'Unknown';
    sheet('settings', 'Settings',
      toggle('Hands-free: keep listening after each spoken reply', handsFree, v => { handsFree = v; saved('handsfree', v ? '1' : '0'); }),
      toggle('Mute voice', sound.muted, setMuted),
      row('Speech recognition and replies (Groq)', status.groq ? 'Key added' : 'Needs GROQ_API_KEY'),
      row('Voice (Fish Audio)', status.fish ? 'Key added' : 'Needs FISH_API_KEY and FISH_MODEL_ID'),
      row('Gmail and Calendar', g),
      ...(status.google === 'ready' ? [button('Connect Google', async () => { try { location.href = (await api('/api/google/connect', {})).url; } catch (e) { toast(e.message); } })] : []),
      ...(status.google === 'connected' ? [button('Disconnect Google', async () => { try { await api('/api/google/disconnect', {}); await refresh(); sheets.settings(); } catch (e) { toast(e.message); } })] : []),
      ...(status.fish ? [button('Test voice', () => { $('#sheet').close(); run(my => reply('All systems online. At your service.', my, false)); })] : []));
  },
};
function setMuted(v) { sound.muted = v; saved('muted', v ? '1' : '0'); if (v && activity === 'speaking') stopAll(); render(); }

/* ---------- controls ---------- */
const actions = {
  mic() { if (activity === 'listening') sound.finish(); else if (activity !== 'idle') stopAll(); else listen(); },
  stop: stopAll, mute: () => setMuted(!sound.muted), approve: () => decide(true), deny: () => decide(false),
  home() { $('#sheet').close(); refresh(); }, goals: () => sheets.goals(), addgoal: () => sheets.goals(true), history: () => sheets.history(), menu: () => sheets.menu(), settings: () => sheets.settings(), schedule: () => sheets.schedule(),
  gmail: () => open(gmailUrl()), mail: b => { const m = mail?.emails[b.dataset.i]; if (m) open(gmailUrl(m)); },
  tick: b => { const g = goals.goals[b.dataset.i]; if (g) changeGoal('done', { id: g.id, done: !g.done }); },
  close: () => $('#sheet').close(),
  weather: () => run(async my => {
    await loadWeather(); if (my !== turn) return;
    if (!weather) throw new Error('The weather service is unavailable.');
    const w = weather, t = w.days[1]; bind('you', 'Check the weather');
    await reply(`It's ${w.temp} degrees and ${w.text.toLowerCase()} in Cape Town, with a ${w.rain} percent chance of rain today.` + (t ? ` Tomorrow: ${t.text.toLowerCase()}, high of ${t.max}.` : ''), my, false);
  }),
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (b) actions[b.dataset.act](b);
  else if (e.target === $('#sheet')) $('#sheet').close();
});
$$('.ask').forEach(f => f.addEventListener('submit', e => { e.preventDefault(); const t = f.q.value.trim(); if (!t) return; f.q.value = ''; ask(t); }));
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').open && activity !== 'idle') stopAll(); });
addEventListener('offline', () => setOnline(false));
addEventListener('online', loadStatus);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !booting) refresh(); });

/* ---------- start ---------- */
async function start() {
  clock(); bind('reply', '“How can I help you today?”'); showMail('Loading…'); showGoals(goals);
  await Promise.all([$('#photo').decode(), document.fonts.ready]);
  fx = new FX($('#fx'), $('#photo'), $('#boot'), { mic: () => sound.micLevels(), voice: () => sound.voiceLevels() });
  online = navigator.onLine;
  const ready = refresh(); // data loads while the interface powers on
  await fx.powerOn();
  booting = false;
  if (!Object.keys(status).length) online = false;
  render(); await ready; render();
  const note = decodeURIComponent(location.hash.slice(1));
  if (note.startsWith('google')) { history.replaceState(null, '', '/'); toast(note === 'google-connected' ? 'Google connected.' : note.slice(13)); }
  setInterval(() => { if (!document.hidden) loadStatus(); }, 15e3);
  setInterval(() => { if (!document.hidden && online) { loadMail(); loadGoals(); } }, 60e3);
  setInterval(() => { if (!document.hidden && online) loadWeather(); }, 10 * 60e3);
}
start().catch(e => { $('#boot').hidden = true; toast('The interface could not start: ' + e.message); });
