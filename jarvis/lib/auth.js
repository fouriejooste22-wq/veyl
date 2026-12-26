import { createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto';
import { UserError } from './util.js';

const DAYS = 90 * 864e5;
const sha = s => createHash('sha256').update(s).digest();
const same = (a, b) => timingSafeEqual(sha(a), sha(b));

/** Password login with a signed cookie. Changing the password logs every device out. */
export class Auth {
  constructor(password, store, secure) {
    Object.assign(this, { password, store, secure });
    this.key = scryptSync(password, 'jarvis-cookie-v1', 32);
  }
  sign(v) { return createHmac('sha256', this.key).update(v).digest('base64url'); }

  async login(password) {
    const now = Date.now(), recent = f => f.filter(t => now - t < 10 * 60e3);
    if (recent(await this.store.read('fails')).length >= 20) throw new UserError('Too many wrong passwords. Wait 10 minutes.', 429);
    if (!same(String(password), this.password)) {
      await this.store.update('fails', f => { f.splice(0, f.length, ...recent(f), now); });
      throw new UserError('Wrong password.', 401);
    }
    const until = String(now + DAYS);
    return `jarvis=${until}.${this.sign(until)}; Path=/; Max-Age=${DAYS / 1000}; HttpOnly; SameSite=Lax${this.secure ? '; Secure' : ''}`;
  }
  ok(cookies) {
    const [until, mac] = ((cookies || '').match(/(?:^|;\s*)jarvis=([^;]+)/)?.[1] || '').split('.');
    return !!mac && same(mac, this.sign(until)) && Number(until) > Date.now();
  }
}
