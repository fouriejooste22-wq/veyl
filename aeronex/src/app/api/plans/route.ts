import { handler, body } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { computePlan } from "@/lib/server/plan";
import { getAircraft, listPlans, savePlan, saveSettings } from "@/lib/server/store";
import type { FlightPlanInput, PlanResult } from "@/lib/plan/types";

export const GET = handler(async () => {
  const u = await requireUser();
  return { plans: listPlans(u.id).map((p) => ({ id: p.id, title: p.title, departure: p.input.departure, destination: p.input.destination, aircraftId: p.input.aircraftId, departureTimeUtc: p.input.departureTimeUtc, updatedAt: p.updatedAt })) };
});

/** Save (and compute unless a fresh result is supplied). Body: { input, result?, activate? } */
export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const { input, result, activate } = await body<{ input: FlightPlanInput; result?: PlanResult | null; activate?: boolean }>(req);
  if (!input?.departure || !input?.destination) throw new HttpError(400, "Departure and destination are required.");
  const ac = getAircraft(u.id, input.aircraftId);
  if (!ac) throw new HttpError(400, "Select an aircraft profile.");
  let res = result ?? null;
  let computeError: string | null = null;
  if (!res) { try { res = await computePlan(input, ac); } catch (e) { res = null; computeError = (e as Error).message; } }
  const rec = savePlan(u.id, input, res);
  if (activate !== false) saveSettings(u.id, { activePlanId: rec.id });
  return { plan: rec, computeError };
});
