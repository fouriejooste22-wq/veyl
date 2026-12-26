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
    .map(([text, period], i) => ({ id: `start-${i}`, text, period, doneOn: null })),
  activeDays: [],
});

export class Goals {
  constructor(store, now = today) { this.store = store; this.now = now; }

  isDone(g) { return !!g.doneOn && periodKey(g.period, g.doneOn) === periodKey(g.period, this.now()); }

  async view() {
    const data = await this.store.read('goals');
    const goals = data.goals.map(g => ({ id: g.id, text: g.text, period: g.period, done: this.isDone(g) }));
    const progress = {};
    for (const p of PERIODS) {
      const all = goals.filter(g => g.period === p);
      progress[p] = all.length ? Math.round(all.filter(g => g.done).length / all.length * 100) : null;
    }
    return { goals, progress, streak: this.streak(data.activeDays) };
  }

  /** Consecutive days with at least one completed goal. Today only counts once something is done. */
  streak(activeDays) {
    const days = new Set(activeDays);
    let day = this.now(), n = 0;
    if (!days.has(day)) day = addDays(day, -1);
    while (days.has(day)) { n++; day = addDays(day, -1); }
    return n;
  }

  async add(text, period = 'daily') {
    text = String(text ?? '').trim().slice(0, 120);
    if (!text) throw new UserError('A goal needs some text.');
    if (!PERIODS.includes(period)) throw new UserError('Period must be daily, weekly or monthly.');
    const g = { id: randomUUID(), text, period, doneOn: null };
    return this.store.update('goals', d => {
      if (d.goals.length >= 100) throw new UserError('You already have 100 goals. Delete some first.');
      d.goals.push(g);
      return g;
    });
  }

  async get(id) { return this.find(await this.store.read('goals'), id); }

  find(d, id) {
    const g = d.goals.find(g => g.id === id);
    if (!g) throw new UserError('That goal no longer exists.', 404);
    return g;
  }

  setDone(id, done) {
    return this.store.update('goals', d => {
      const g = this.find(d, id), day = this.now(), active = new Set(d.activeDays);
      g.doneOn = done ? day : null;
      if (d.goals.some(x => x.doneOn === day)) active.add(day); else active.delete(day);
      d.activeDays = [...active].sort().slice(-1000);
      return g;
    });
  }

  remove(id) {
    return this.store.update('goals', d => {
      const g = this.find(d, id);
      d.goals = d.goals.filter(x => x !== g);
      return g;
    });
  }
}
