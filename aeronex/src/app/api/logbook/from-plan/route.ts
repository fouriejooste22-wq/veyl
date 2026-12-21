import { handler, body } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { getAircraft, getPlan, getTracking, saveLog } from "@/lib/server/store";

/** Create a logbook entry from a plan + its tracking times (actual times when recorded, else planned). */
export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const { planId } = await body<{ planId: string }>(req);
  const p = getPlan(u.id, planId);
  if (!p) throw new HttpError(404, "Plan not found");
  const ac = getAircraft(u.id, p.input.aircraftId);
  const t = getTracking(u.id);
  const tr = t?.planId === planId ? t : null;
  const off = tr?.offBlock ?? tr?.takeoff ?? p.result?.times.offBlock ?? p.input.departureTimeUtc;
  const on = tr?.onBlock ?? tr?.landing ?? p.result?.times.onBlock ?? null;
  const dur = on ? Math.max(0, (new Date(on).getTime() - new Date(off).getTime()) / 60e3) : p.result?.times.blockTimeMin ?? 0;
  const fuelUsed = tr?.telemetry?.fuelKg != null && p.result ? Math.max(0, p.result.fuel.blockKg - tr.telemetry.fuelKg) : p.result ? p.result.fuel.tripKg + p.result.fuel.taxiKg : null;
  return {
    entry: saveLog(u.id, {
      id: "", date: off.slice(0, 10), flightNumber: p.input.flightNumber || p.input.callsign, aircraftType: ac?.icaoType ?? "", aircraftName: ac?.name ?? "", registration: ac?.registration ?? "",
      departure: p.input.departure, destination: p.input.destination, offBlock: off, onBlock: on, durationMin: Math.round(dur), distanceNm: Math.round(p.result?.profile.totalDistNm ?? 0),
      fuelUsedKg: fuelUsed != null ? Math.round(fuelUsed) : null, landings: 1, simulator: "MSFS 2024", notes: tr?.onBlock ? "Times from tracking" : "Planned times (no actual times recorded)", planId,
    }),
  };
});
