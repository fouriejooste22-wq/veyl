import "server-only";
import { cached, fetchJson } from "../server/cache";
import { parseIcaoNotam, type Notam } from "./parse";

/**
 * FAA NOTAM API (https://api.faa.gov — "NOTAM API"). Requires a free FAA API Portal account:
 * set FAA_NOTAM_CLIENT_ID and FAA_NOTAM_CLIENT_SECRET. Coverage: FAA-published NOTAMs incl. many
 * international locations via the US NOTAM System. Endpoint is configurable via FAA_NOTAM_URL in
 * case the FAA migrates the service (NOTAM modernisation / NMS).
 */
const URL_BASE = process.env.FAA_NOTAM_URL || "https://external-api.faa.gov/notamapi/v1/notams";
export const FAA_SOURCE = "FAA NOTAM API";
export const faaConfigured = () => Boolean(process.env.FAA_NOTAM_CLIENT_ID && process.env.FAA_NOTAM_CLIENT_SECRET);

interface FaaItem { properties?: { coreNOTAMData?: { notam?: Record<string, string>; notamTranslation?: { type: string; formattedText: string }[] } } }

export async function faaNotams(icao: string): Promise<{ value: Notam[]; cachedAt: number; stale: boolean }> {
  return cached(`faa:${icao}`, 20 * 60_000, async () => {
    const out: Notam[] = [];
    for (let page = 1; page <= 5; page++) {
      const res = await fetchJson<{ items?: FaaItem[]; totalPages?: number }>(`${URL_BASE}?icaoLocation=${encodeURIComponent(icao)}&pageSize=100&pageNum=${page}`, {
        headers: { client_id: process.env.FAA_NOTAM_CLIENT_ID!, client_secret: process.env.FAA_NOTAM_CLIENT_SECRET! },
      });
      for (const it of res.items ?? []) {
        const n = it.properties?.coreNOTAMData?.notam ?? {};
        const icaoText = it.properties?.coreNOTAMData?.notamTranslation?.find((t) => t.type === "ICAO")?.formattedText;
        const parsed = parseIcaoNotam(icaoText ?? n.text ?? "", FAA_SOURCE);
        if (!icaoText) {
          parsed.id = n.number ? `${n.series ?? ""}${n.number}` : parsed.id;
          parsed.location = n.icaoLocation ?? n.location ?? parsed.location;
          parsed.start = n.effectiveStart ? new Date(n.effectiveStart).toISOString() : parsed.start;
          parsed.end = n.effectiveEnd && n.effectiveEnd !== "PERM" ? new Date(n.effectiveEnd).toISOString() : null;
          parsed.permanent = n.effectiveEnd === "PERM";
        }
        out.push(parsed);
      }
      if (!res.totalPages || page >= res.totalPages) break;
    }
    return out;
  });
}
