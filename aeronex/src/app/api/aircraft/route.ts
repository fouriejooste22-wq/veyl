import { handler, body } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { deleteAircraft, listAircraft, saveAircraft } from "@/lib/server/store";
import type { AircraftProfile } from "@/lib/aircraft/types";

export const GET = handler(async () => listAircraft((await requireUser()).id));

export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const { aircraft } = await body<{ aircraft: AircraftProfile }>(req);
  if (!aircraft?.name?.trim() || !aircraft.icaoType?.trim()) throw new HttpError(400, "Name and ICAO type are required.");
  if (!aircraft.perf || (!aircraft.perf.cruiseMach && !aircraft.perf.cruiseTasKt)) throw new HttpError(400, "A cruise Mach or cruise TAS is required.");
  return { aircraft: saveAircraft(u.id, { ...aircraft, icaoType: aircraft.icaoType.toUpperCase().trim(), registration: aircraft.registration?.toUpperCase().trim() ?? "" }) };
});

export const DELETE = handler(async (req: Request) => {
  const u = await requireUser();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id required");
  deleteAircraft(u.id, id);
  return { ok: true };
});
