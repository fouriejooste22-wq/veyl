import { randomUUID } from 'node:crypto';
import { UserError, addDays, today } from './util.js';

export const PERIODS = ['daily', 'weekly', 'monthly'];

export function periodKey(period, day) {
  if (period === 'daily') return day;
  if (period === 'monthly') return day.slice(0, 7);
  const dow = (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -dow);
}

export const seedGoals = () => ({
  goals: [['Complete homework', 'daily'], ['Train for cricket', 'weekly'], ['Plan Zanzibar trip', 'monthly'], ['Hit 1000 YouTube subs', 'monthly']]
    .map(([text, period]) => ({ id: randomUUID(), text, period, doneOn: null })),
  activeDays: [],
});

export class Goals {
  constructor(store, now = today) { this.store = store; this.now = now; }

  isDone(g) { return !!g.doneOn && periodKey(g.period, g.doneOn) === periodKey(g.period, this.now()); }

  view() {
    const goals = this.store.data.goals.map(g => ({ id: g.id, text: g.text, period: g.period, done: this.isDone(g) }));
    const progress = {};
    for (const p of PERIODS) {
      const all = goals.filter(g => g.period === p);
      progress[p] = all.length ? Math.round(all.filter(g => g.done).length / all.length * 100) : null;
    }
    return { goals, progress, streak: this.streak() };
  }

  /** Consecutive days with at least one completed goal. Today only counts once something is done. */
  streak() {
    const days = new Set(this.store.data.activeDays);
    let day = this.now(), n = 0;
    if (!days.has(day)) day = addDays(day, -1);
    while (days.has(day)) { n++; day = addDays(day, -1); }
    return n;
  }

  add(text, period = 'daily') {
    text = String(text ?? '').trim().slice(0, 120);
    if (!text) throw new UserError('A goal needs some text.');
    if (!PERIODS.includes(period)) throw new UserError('Period must be daily, weekly or monthly.');
    if (this.store.data.goals.length >= 100) throw new UserError('You already have 100 goals. Delete some first.');
    const g = { id: randomUUID(), text, period, doneOn: null };
    this.store.data.goals.push(g);
    this.store.save();
    return g;
  }

  find(id) {
    const g = this.store.data.goals.find(g => g.id === id);
    if (!g) throw new UserError('That goal no longer exists.', 404);
    return g;
  }

  setDone(id, done) {
    const g = this.find(id), d = this.store.data, day = this.now();
    g.doneOn = done ? day : null;
    const active = new Set(d.activeDays);
    if (d.goals.some(x => x.doneOn === day)) active.add(day); else active.delete(day);
    d.activeDays = [...active].sort().slice(-1000);
    this.store.save();
    return g;
  }

  remove(id) {
    const g = this.find(id);
    this.store.data.goals = this.store.data.goals.filter(x => x !== g);
    this.store.save();
    return g;
  }
}
