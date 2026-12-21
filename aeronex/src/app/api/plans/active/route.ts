import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { activePlan, getAircraft } from "@/lib/server/store";
export const GET = handler(async () => {
  const u = await requireUser();
  const p = activePlan(u.id);
  return { plan: p, aircraft: p ? getAircraft(u.id, p.input.aircraftId) : null };
});
