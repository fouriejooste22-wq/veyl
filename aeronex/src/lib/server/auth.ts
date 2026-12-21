import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { userDb } from "./db";

export const SESSION_COOKIE = "aeronex_session";
const SESSION_DAYS = 30;

export interface User { id: number; email: string; name: string; bridge_token: string | null; }

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, saltHex, hashHex] = stored.split("$");
  if (alg !== "scrypt" || !saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, "hex"), 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(hashHex, "hex");
  return expected.length === hash.length && crypto.timingSafeEqual(expected, hash);
}

export function signupAllowed(): boolean {
  if (process.env.AERONEX_ALLOW_SIGNUP === "false") {
    const n = (userDb().prepare("SELECT COUNT(*) c FROM users").get() as { c: number }).c;
    return n === 0; // the first account can always be created
  }
  return true;
}

export function createUser(email: string, name: string, password: string): User {
  const db = userDb();
  const info = db.prepare("INSERT INTO users (email, name, pass_hash, created_at, bridge_token) VALUES (?,?,?,?,?)")
    .run(email.toLowerCase().trim(), name.trim(), hashPassword(password), new Date().toISOString(), crypto.randomBytes(24).toString("hex"));
  return db.prepare("SELECT id, email, name, bridge_token FROM users WHERE id=?").get(info.lastInsertRowid) as User;
}

export function findUserByEmail(email: string) {
  return userDb().prepare("SELECT * FROM users WHERE email=?").get(email.toLowerCase().trim()) as (User & { pass_hash: string }) | undefined;
}

export async function startSession(userId: number) {
  const id = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  const exp = new Date(now.getTime() + SESSION_DAYS * 86400e3);
  userDb().prepare("INSERT INTO sessions VALUES (?,?,?,?)").run(id, userId, now.toISOString(), exp.toISOString());
  (await cookies()).set(SESSION_COOKIE, id, {
    httpOnly: true, sameSite: "lax", path: "/", expires: exp,
    secure: process.env.NODE_ENV === "production" && process.env.AERONEX_INSECURE_COOKIES !== "true",
  });
}

export async function endSession() {
  const c = await cookies();
  const id = c.get(SESSION_COOKIE)?.value;
  if (id) userDb().prepare("DELETE FROM sessions WHERE id=?").run(id);
  c.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const row = userDb().prepare(`SELECT u.id, u.email, u.name, u.bridge_token, s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?`).get(id) as (User & { expires_at: string }) | undefined;
  if (!row || new Date(row.expires_at) < new Date()) return null;
  return { id: row.id, email: row.email, name: row.name, bridge_token: row.bridge_token };
}

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new HttpError(401, "Not signed in");
  return u;
}

export function userByBridgeToken(token: string): User | null {
  if (!token || token.length < 20) return null;
  return (userDb().prepare("SELECT id, email, name, bridge_token FROM users WHERE bridge_token=?").get(token) as User | undefined) ?? null;
}

export function rotateBridgeToken(userId: number): string {
  const t = crypto.randomBytes(24).toString("hex");
  userDb().prepare("UPDATE users SET bridge_token=? WHERE id=?").run(t, userId);
  return t;
}

export function changePassword(userId: number, current: string, next: string): boolean {
  const row = userDb().prepare("SELECT pass_hash FROM users WHERE id=?").get(userId) as { pass_hash: string } | undefined;
  if (!row || !verifyPassword(current, row.pass_hash)) return false;
  userDb().prepare("UPDATE users SET pass_hash=? WHERE id=?").run(hashPassword(next), userId);
  return true;
}
