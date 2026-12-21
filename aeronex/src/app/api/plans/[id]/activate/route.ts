import { handler } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { getPlan, saveSettings } from "@/lib/server/store";
export const POST = handler(async (_r: Request, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requireUser();
  const id = (await ctx.params).id;
  if (!getPlan(u.id, id)) throw new HttpError(404, "Plan not found");
  saveSettings(u.id, { activePlanId: id });
  return { ok: true };
});
