import { NextResponse } from "next/server";
import { userByBridgeToken } from "@/lib/server/auth";
import { getTracking, getSettings, saveTracking } from "@/lib/server/store";
import { emptyTracking } from "@/lib/tracking";

/**
 * Simulator bridge endpoint (PC only — e.g. the SimConnect reference bridge in /bridge).
 * Authorization: Bearer <bridge token from Settings>. Body: { lat, lon, altitudeFt, groundSpeedKt, trackTrue, fuelKg, simulator }
 */
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const u = userByBridgeToken(token);
  if (!u) return NextResponse.json({ error: "Invalid bridge token" }, { status: 401 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const lat = Number(b.lat), lon = Number(b.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return NextResponse.json({ error: "lat/lon required" }, { status: 400 });
  const num = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const s = getSettings(u.id);
  let t = getTracking(u.id);
  if (!t || t.planId !== s.activePlanId) t = emptyTracking(s.activePlanId);
  t.telemetry = { lat, lon, altitudeFt: num(b.altitudeFt), groundSpeedKt: num(b.groundSpeedKt), trackTrue: num(b.trackTrue), fuelKg: num(b.fuelKg), receivedAt: new Date().toISOString(), simulator: typeof b.simulator === "string" ? b.simulator.slice(0, 40) : null };
  if (t.status === "PRE-FLIGHT" && (t.telemetry.groundSpeedKt ?? 0) > 50) { t.status = "ENROUTE"; t.takeoff ??= t.telemetry.receivedAt; }
  saveTracking(u.id, t);
  return NextResponse.json({ ok: true });
}
