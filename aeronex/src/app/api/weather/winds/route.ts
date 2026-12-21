import { handler, body } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { upperWindsAt, OPEN_METEO_SOURCE } from "@/lib/weather/openmeteo";

/**
 * POST { fl, points:[{lat,lon,time?}] }  → winds at each point
 * GET  ?fl=&west=&south=&east=&north=&time=  → grid for the map (≤ 63 points)
 */
export const POST = handler(async (req: Request) => {
  await requireUser();
  const { fl, points } = await body<{ fl: number; points: { lat: number; lon: number; time?: string }[] }>(req);
  if (!fl || fl < 10 || fl > 600) throw new HttpError(400, "Flight level out of range");
  if (!Array.isArray(points) || !points.length || points.length > 120) throw new HttpError(400, "Provide 1–120 points");
  const r = await upperWindsAt(points.map((p) => ({ lat: p.lat, lon: p.lon, time: p.time ? new Date(p.time) : new Date() })), fl * 100);
  return { winds: r.value, source: OPEN_METEO_SOURCE, fetchedAt: new Date(r.cachedAt).toISOString(), stale: r.stale };
});

export const GET = handler(async (req: Request) => {
  await requireUser();
  const sp = new URL(req.url).searchParams;
  const fl = Number(sp.get("fl") ?? 350);
  const w = +sp.get("west")!, s = +sp.get("south")!, e = +sp.get("east")!, n = +sp.get("north")!;
  if (![w, s, e, n].every(Number.isFinite)) throw new HttpError(400, "bbox required");
  const time = sp.get("time") ? new Date(sp.get("time")!) : new Date();
  const cols = 9, rows = 7;
  const span = e >= w ? e - w : e + 360 - w;
  const pts = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let lon = w + (span * (c + 0.5)) / cols; if (lon > 180) lon -= 360;
    pts.push({ lat: Math.max(-85, Math.min(85, s + ((n - s) * (r + 0.5)) / rows)), lon, time });
  }
  const res = await upperWindsAt(pts, fl * 100);
  return { winds: res.value, source: OPEN_METEO_SOURCE, fetchedAt: new Date(res.cachedAt).toISOString(), stale: res.stale };
});
