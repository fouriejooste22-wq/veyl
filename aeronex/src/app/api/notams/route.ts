import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { faaConfigured, faaNotams, FAA_SOURCE } from "@/lib/notam/faa";

/**
 * GET ?icao=FAOR,FACT → per-airport status:
 *  - "unavailable": no provider configured / provider failed  (≠ "no NOTAMs")
 *  - "ok": provider answered (notams may legitimately be empty)
 */
export const GET = handler(async (req: Request) => {
  await requireUser();
  const ids = [...new Set((new URL(req.url).searchParams.get("icao") ?? "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z0-9]{4}$/.test(s)))].slice(0, 12);
  if (!faaConfigured()) {
    return { configured: false, source: null, results: ids.map((icao) => ({ icao, status: "unavailable", reason: "No NOTAM provider configured (set FAA_NOTAM_CLIENT_ID / FAA_NOTAM_CLIENT_SECRET), or paste NOTAMs manually.", notams: [] })) };
  }
  const results = await Promise.all(ids.map(async (icao) => {
    try {
      const r = await faaNotams(icao);
      return { icao, status: "ok", fetchedAt: new Date(r.cachedAt).toISOString(), stale: r.stale, notams: r.value };
    } catch (e) {
      return { icao, status: "unavailable", reason: (e as Error).message, notams: [] };
    }
  }));
  return { configured: true, source: FAA_SOURCE, results };
});
