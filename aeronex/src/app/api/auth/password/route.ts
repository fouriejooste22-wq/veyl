import { handler, body } from "@/lib/server/api";
import { changePassword, HttpError, requireUser } from "@/lib/server/auth";
export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const { current, next } = await body<{ current: string; next: string }>(req);
  if (!next || next.length < 8) throw new HttpError(400, "New password must be at least 8 characters.");
  if (!changePassword(u.id, current, next)) throw new HttpError(403, "Current password is incorrect.");
  return { ok: true };
});
