import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { getPireps, AWC_SOURCE } from "@/lib/weather/awc";
export const GET = handler(async (req: Request) => {
  await requireUser();
  const b = new URL(req.url).searchParams.get("bbox");
  const [south, west, north, east] = b ? b.split(",").map(Number) : [];
  const r = await getPireps(b ? { south, west, north, east } : undefined);
  return { pireps: r.value, source: AWC_SOURCE, fetchedAt: new Date(r.cachedAt).toISOString(), stale: r.stale };
});
