import { handler } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { verticalProfile, OPEN_METEO_SOURCE } from "@/lib/weather/openmeteo";
export const GET = handler(async (req: Request) => {
  await requireUser();
  const sp = new URL(req.url).searchParams;
  const lat = Number(sp.get("lat")), lon = Number(sp.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new HttpError(400, "lat/lon required");
  const r = await verticalProfile(lat, lon, sp.get("time") ? new Date(sp.get("time")!) : new Date());
  return { ...r.value, source: OPEN_METEO_SOURCE, fetchedAt: new Date(r.cachedAt).toISOString(), stale: r.stale };
});
