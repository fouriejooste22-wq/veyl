import { handler, body } from "@/lib/server/api";
import { createUser, findUserByEmail, HttpError, signupAllowed, startSession } from "@/lib/server/auth";

export const POST = handler(async (req: Request) => {
  const { email, name, password } = await body<{ email: string; name: string; password: string }>(req);
  if (!signupAllowed()) throw new HttpError(403, "Sign-up is disabled on this server.");
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
  if (!name?.trim()) throw new HttpError(400, "Enter your name.");
  if (!password || password.length < 8) throw new HttpError(400, "Password must be at least 8 characters.");
  if (findUserByEmail(email)) throw new HttpError(409, "An account with this email already exists.");
  const u = createUser(email, name, password);
  await startSession(u.id);
  return { ok: true, user: { id: u.id, email: u.email, name: u.name } };
});
