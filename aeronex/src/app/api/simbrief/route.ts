import { handler, body } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { cached, fetchJson } from "@/lib/server/cache";
import { parseSimbriefOfp, simbriefToPlanInput } from "@/lib/sim/simbrief";
import { defaultPlanInput } from "@/lib/plan/types";
import { getSettings, listAircraft } from "@/lib/server/store";

/** POST { username?, userid? } → latest OFP summary + AERONEX plan input built from it. */
export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const b = await body<{ username?: string; userid?: string }>(req);
  const settings = getSettings(u.id);
  const username = (b.username ?? settings.simbriefUsername ?? "").trim();
  const userid = (b.userid ?? "").trim();
  if (!username && !userid) throw new HttpError(400, "Enter your SimBrief username (Settings → SimBrief).");
  const q = userid ? `userid=${encodeURIComponent(userid)}` : `username=${encodeURIComponent(username)}`;
  let ofp: Record<string, unknown>;
  try {
    ofp = (await cached(`sb:${q}`, 60_000, () => fetchJson<Record<string, unknown>>(`https://www.simbrief.com/api/xml.fetcher.php?${q}&json=1`, { timeoutMs: 20000 }))).value;
  } catch (e) {
    const m = (e as Error).message;
    if (/HTTP 400/.test(m)) {
      const status = /HTTP 400: (.+)$/.exec(m)?.[1] ?? "";
      throw new HttpError(404, `SimBrief returned no flight plan for this user${status ? ` (${status})` : ""} — check the username and that an OFP has been generated.`);
    }
    throw new HttpError(502, `SimBrief unavailable: ${m}`);
  }
  const fetchStatus = (ofp.fetch as { status?: string } | undefined)?.status;
  if (fetchStatus && fetchStatus !== "Success") throw new HttpError(404, `SimBrief: ${fetchStatus}`);
  const sb = parseSimbriefOfp(ofp);
  const { fleet, templates } = listAircraft(u.id);
  const match = fleet.find((a) => a.registration && a.registration === sb.registration) ?? fleet.find((a) => a.icaoType === sb.aircraftIcao) ?? templates.find((t) => t.icaoType === sb.aircraftIcao);
  const input = simbriefToPlanInput(sb, { ...defaultPlanInput(), fuelPolicy: settings.fuelPolicy }, match?.id ?? settings.defaultAircraftId);
  return { ofp: sb, input, aircraftMatched: Boolean(match) };
});
