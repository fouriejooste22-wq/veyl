import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './util.js';
import { seedGoals } from './goals.js';

const DEFAULTS = { goals: seedGoals, history: () => [], google: () => ({}), pending: () => ({}), flow: () => ({}), fails: () => [] };

/*
 * Both stores offer:
 *   read(name)        the current data
 *   update(name, fn)  change the data inside fn(data) and return fn's result; nothing is saved if fn throws.
 * An update is atomic, even between two servers. fn must be synchronous and may run again after a conflict.
 */
export class FileStore {
  constructor(dir) { this.dir = dir; fs.mkdirSync(dir, { recursive: true }); }
  file(name) { return path.join(this.dir, name + '.json'); }
  load(name) { const f = this.file(name); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : DEFAULTS[name](); }
  async read(name) { return this.load(name); }
  async update(name, fn) {
    const data = this.load(name), out = fn(data), tmp = this.file(name) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, this.file(name));
    return out;
  }
}

export class BlobStore {
  constructor(blobs) { this.blobs = blobs; }
  async read(name) { return await this.blobs.get(name, { type: 'json' }) ?? DEFAULTS[name](); }
  async update(name, fn) {
    for (let i = 0; i < 6; i++) {
      const found = await this.blobs.getWithMetadata(name, { type: 'json' });
      const data = found?.data ?? DEFAULTS[name](), out = fn(data);
      const { modified } = await this.blobs.setJSON(name, data, found ? { onlyIfMatch: found.etag } : { onlyIfNew: true });
      if (modified) return out;
      await new Promise(r => setTimeout(r, 40 + Math.random() * 120));
    }
    throw new UserError('Storage is busy. Try again.', 503);
  }
}
