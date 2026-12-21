import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { getSigmets, AWC_SOURCE } from "@/lib/weather/awc";
export const GET = handler(async () => {
  await requireUser();
  const r = await getSigmets();
  const now = Date.now();
  const active = r.value.filter((s) => !s.validTo || new Date(s.validTo).getTime() >= now);
  return { sigmets: active, source: AWC_SOURCE, fetchedAt: new Date(r.cachedAt).toISOString(), stale: r.stale };
});
