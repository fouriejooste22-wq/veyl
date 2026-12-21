import { handler, body } from "@/lib/server/api";
import { findUserByEmail, HttpError, startSession, verifyPassword } from "@/lib/server/auth";

export const POST = handler(async (req: Request) => {
  const { email, password } = await body<{ email: string; password: string }>(req);
  const u = email ? findUserByEmail(email) : undefined;
  if (!u || !verifyPassword(password ?? "", u.pass_hash)) throw new HttpError(401, "Incorrect email or password.");
  await startSession(u.id);
  return { ok: true };
});
