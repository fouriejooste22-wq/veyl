import { handler, body } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { computePlan } from "@/lib/server/plan";
import { getAircraft } from "@/lib/server/store";
import type { FlightPlanInput } from "@/lib/plan/types";

export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const { input } = await body<{ input: FlightPlanInput }>(req);
  const ac = getAircraft(u.id, input.aircraftId);
  if (!ac) throw new HttpError(400, "Select an aircraft profile.");
  return { result: await computePlan(input, ac) };
});
