import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { getMetars, AWC_SOURCE } from "@/lib/weather/awc";
export const GET = handler(async (req: Request) => {
  await requireUser();
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",");
  const r = await getMetars(ids);
  return { metars: r.value, source: AWC_SOURCE, fetchedAt: new Date(r.cachedAt).toISOString(), stale: r.stale };
});
