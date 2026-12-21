import { handler, body } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { deleteLog, listLog, saveLog } from "@/lib/server/store";
import { logStats, type LogEntry } from "@/lib/logbook";

export const GET = handler(async () => {
  const u = await requireUser();
  const entries = listLog(u.id);
  return { entries, stats: logStats(entries) };
});
export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const { entry } = await body<{ entry: LogEntry }>(req);
  if (!entry || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) throw new HttpError(400, "Flight date (YYYY-MM-DD) required.");
  if (!/^[A-Z0-9]{3,4}$/.test(entry.departure ?? "") || !/^[A-Z0-9]{3,4}$/.test(entry.destination ?? "")) throw new HttpError(400, "Departure and destination ICAO codes required.");
  if (!(entry.durationMin >= 0)) throw new HttpError(400, "Duration must be zero or more.");
  return { entry: saveLog(u.id, entry) };
});
export const DELETE = handler(async (req: Request) => {
  const u = await requireUser();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id required");
  deleteLog(u.id, id);
  return { ok: true };
});
