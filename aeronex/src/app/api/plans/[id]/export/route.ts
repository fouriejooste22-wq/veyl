import { handler } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { getAircraft, getPlan } from "@/lib/server/store";
import { getAirport } from "@/lib/server/nav";
import { toMsfsPln, toXplaneFms, icaoFpl } from "@/lib/sim/export";

export const GET = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requireUser();
  const p = getPlan(u.id, (await ctx.params).id);
  if (!p) throw new HttpError(404, "Plan not found");
  if (!p.result) throw new HttpError(409, "Plan has not been computed yet — open it in the planner and calculate.");
  const fmt = new URL(req.url).searchParams.get("format") ?? "json";
  const pts = p.result.route.points;
  const dep = getAirport(p.input.departure), arr = getAirport(p.input.destination);
  const base = `${p.input.departure}${p.input.destination}`;
  const file = (content: string, name: string, type: string) => new Response(content, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"` } });
  switch (fmt) {
    case "pln": return file(toMsfsPln(p.input, pts, dep?.elev_ft ?? 0, arr?.elev_ft ?? 0, dep?.name, arr?.name), `${base}.pln`, "application/xml");
    case "fms": return file(toXplaneFms(p.input, pts, dep?.elev_ft ?? 0, arr?.elev_ft ?? 0, p.result.navdata.airac), `${base}.fms`, "text/plain");
    case "fpl": {
      const ac = getAircraft(u.id, p.input.aircraftId);
      return file(icaoFpl(p.input, { icaoType: ac?.icaoType ?? "ZZZZ", wake: ac?.wakeCategory ?? "M", equipment: ac?.equipment ?? "S/C", routeString: p.result.route.routeString, tasKt: p.result.profile.avgTasKt, eetMin: p.result.profile.timeMin, registration: ac?.registration ?? "" }), `${base}-FPL.txt`, "text/plain");
    }
    case "txt": return file(p.result.route.routeString + "\n", `${base}-route.txt`, "text/plain");
    case "json": return file(JSON.stringify({ format: "aeronex-plan/1", exportedAt: new Date().toISOString(), plan: p.input, result: p.result }, null, 2), `${base}.aeronex.json`, "application/json");
    default: throw new HttpError(400, "Unknown format");
  }
});
