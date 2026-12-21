import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { navStatus } from "@/lib/server/nav";
import { faaConfigured } from "@/lib/notam/faa";
import { fetchJson } from "@/lib/server/cache";

async function probe(url: string) {
  const t = Date.now();
  try { await fetchJson(url, { timeoutMs: 8000 }); return { ok: true, ms: Date.now() - t }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export const GET = handler(async (req: Request) => {
  await requireUser();
  const deep = new URL(req.url).searchParams.get("probe") === "1";
  const providers = {
    awc: { name: "NOAA Aviation Weather Center", auth: "None", configured: true, ...(deep ? await probe("https://aviationweather.gov/api/data/metar?ids=KJFK&format=json") : {}) },
    openMeteo: { name: "Open-Meteo upper winds", auth: process.env.OPEN_METEO_API_KEY ? "API key (commercial)" : "None (non-commercial)", configured: true, ...(deep ? await probe("https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0&hourly=wind_speed_250hPa&forecast_days=1") : {}) },
    simbrief: { name: "SimBrief OFP fetcher", auth: "SimBrief username (public)", configured: true },
    faaNotam: { name: "FAA NOTAM API", auth: "FAA_NOTAM_CLIENT_ID / SECRET", configured: faaConfigured() },
    rainviewer: { name: "RainViewer radar tiles", auth: "None", configured: true },
  };
  return { nav: navStatus(), providers, serverTime: new Date().toISOString() };
});
