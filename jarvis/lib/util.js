import fs from 'node:fs';
import path from 'node:path';

export const TZ = 'Africa/Johannesburg';

/** An error whose message is safe and useful to show to the user. */
export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** Today's date in Cape Town, YYYY-MM-DD. */
export const today = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export const addDays = (day, n) =>
  new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export class JsonFile {
  constructor(file, fallback) {
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
  }
  save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}

export async function call(name, url, opts = {}, timeout = 30000) {
  try {
    return await fetch(url, { ...opts, signal: AbortSignal.timeout(timeout) });
  } catch (e) {
    throw new UserError(e.name === 'TimeoutError' ? `${name} took too long to answer.` : `Can't reach ${name}.`, 502);
  }
}
