import { handler, body } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { getTracking, getSettings, saveTracking } from "@/lib/server/store";
import { emptyTracking, type TrackingState } from "@/lib/tracking";

export const GET = handler(async () => {
  const u = await requireUser();
  const s = getSettings(u.id);
  let t = getTracking(u.id);
  if (!t || t.planId !== s.activePlanId) t = { ...emptyTracking(s.activePlanId), telemetry: t?.telemetry ?? null };
  return { tracking: t, bridgeToken: u.bridge_token };
});

/** POST { action: "offblock"|"takeoff"|"landing"|"onblock"|"manual"|"reset", manual?, at? } */
export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const b = await body<{ action: string; at?: string; manual?: TrackingState["manual"] }>(req);
  const s = getSettings(u.id);
  let t = getTracking(u.id);
  if (!t || t.planId !== s.activePlanId) t = { ...emptyTracking(s.activePlanId), telemetry: t?.telemetry ?? null };
  const at = b.at ?? new Date().toISOString();
  switch (b.action) {
    case "offblock": t.offBlock = at; t.status = "ENROUTE"; break;
    case "takeoff": t.takeoff = at; t.status = "ENROUTE"; t.offBlock ??= at; break;
    case "landing": t.landing = at; break;
    case "onblock": t.onBlock = at; t.status = "ARRIVED"; break;
    case "manual": t.manual = b.manual ?? null; if (t.status === "PRE-FLIGHT") t.status = "ENROUTE"; break;
    case "reset": t = { ...emptyTracking(s.activePlanId), telemetry: null }; break;
  }
  saveTracking(u.id, t);
  return { tracking: t };
});
