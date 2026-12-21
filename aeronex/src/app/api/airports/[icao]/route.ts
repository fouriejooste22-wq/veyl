import { handler } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { getAirport, getRunways, getFrequencies, navaidsNear, procedureSummary, countryName, regionName } from "@/lib/server/nav";
import { magneticVariation } from "@/lib/server/plan";

export const GET = handler(async (_req: Request, ctx: { params: Promise<{ icao: string }> }) => {
  await requireUser();
  const { icao } = await ctx.params;
  const a = getAirport(icao);
  if (!a) throw new HttpError(404, `Airport ${icao.toUpperCase()} not found`);
  return {
    airport: { ...a, countryName: countryName(a.country), regionName: regionName(a.region), magVar: magneticVariation(a.lat, a.lon) },
    runways: getRunways(a.icao), frequencies: getFrequencies(a.icao), navaids: navaidsNear(a.lat, a.lon), procedures: procedureSummary(a.icao),
    source: "OurAirports (public domain, community maintained — not an official AIP source)",
  };
});
