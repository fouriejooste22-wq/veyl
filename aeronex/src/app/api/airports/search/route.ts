import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { searchAirports, countryName } from "@/lib/server/nav";
export const GET = handler(async (req: Request) => {
  await requireUser();
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return { results: searchAirports(q, 40).map((a) => ({ icao: a.icao, iata: a.iata, name: a.name, city: a.city, country: countryName(a.country), countryCode: a.country, type: a.type, lat: a.lat, lon: a.lon, elevFt: a.elev_ft })) };
});
