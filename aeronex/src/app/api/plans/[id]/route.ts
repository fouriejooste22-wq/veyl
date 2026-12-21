import { handler } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { deletePlan, getPlan, getSettings, saveSettings } from "@/lib/server/store";
type Ctx = { params: Promise<{ id: string }> };
export const GET = handler(async (_r: Request, ctx: Ctx) => {
  const u = await requireUser();
  const p = getPlan(u.id, (await ctx.params).id);
  if (!p) throw new HttpError(404, "Plan not found");
  return { plan: p };
});
export const DELETE = handler(async (_r: Request, ctx: Ctx) => {
  const u = await requireUser();
  const id = (await ctx.params).id;
  deletePlan(u.id, id);
  if (getSettings(u.id).activePlanId === id) saveSettings(u.id, { activePlanId: null });
  return { ok: true };
});
