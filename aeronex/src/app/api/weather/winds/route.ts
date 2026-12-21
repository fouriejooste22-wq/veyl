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
  // Lattice-aligned grid (nice step, ≤ ~10×8 points): panning re-uses the same locations, so cache hits.
  const span = e >= w ? e - w : e + 360 - w;
  const nice = [0.5, 1, 2, 3, 5, 10, 15, 20, 30];
  const step = nice.find((x) => span / x <= 10 && (n - s) / x <= 8) ?? 30;
  const pts = [];
  for (let lat = Math.floor(s / step) * step + step / 2; lat < n; lat += step) {
    if (lat < -85 || lat > 85) continue;
    for (let i = Math.floor(w / step); (i * step + step / 2) < w + span; i++) {
      let lon = i * step + step / 2; if (lon > 180) lon -= 360; if (lon < -180) lon += 360;
      if (i * step + step / 2 >= w) pts.push({ lat, lon, time });
    }
  }
  const res = await upperWindsAt(pts, fl * 100);
  return { winds: res.value, source: OPEN_METEO_SOURCE, fetchedAt: new Date(res.cachedAt).toISOString(), stale: res.stale };
});
