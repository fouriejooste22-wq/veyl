import "server-only";
import crypto from "node:crypto";
import { userDb } from "./db";
import { AIRCRAFT_TEMPLATES, getTemplate } from "../aircraft/catalog";
import type { AircraftProfile } from "../aircraft/types";
import type { FlightPlanInput, PlanResult } from "../plan/types";
import { DEFAULT_SETTINGS, type UserSettings } from "../settings";
import type { LogEntry } from "../logbook";
import type { TrackingState } from "../tracking";

const now = () => new Date().toISOString();
export const newId = (p: string) => `${p}_${crypto.randomBytes(8).toString("hex")}`;

// ---------- settings
export function getSettings(userId: number): UserSettings {
  const row = userDb().prepare("SELECT json FROM settings WHERE user_id=?").get(userId) as { json: string } | undefined;
  return { ...DEFAULT_SETTINGS, ...(row ? JSON.parse(row.json) : {}) };
}
export function saveSettings(userId: number, s: Partial<UserSettings>): UserSettings {
  const merged = { ...getSettings(userId), ...s };
  userDb().prepare("INSERT INTO settings VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET json=excluded.json").run(userId, JSON.stringify(merged));
  return merged;
}

// ---------- aircraft (templates are addressed as "tpl:<id>")
export function listAircraft(userId: number): { fleet: AircraftProfile[]; templates: AircraftProfile[] } {
  const fleet = (userDb().prepare("SELECT json FROM aircraft WHERE user_id=? ORDER BY updated_at DESC").all(userId) as { json: string }[]).map((r) => JSON.parse(r.json));
  return { fleet, templates: AIRCRAFT_TEMPLATES.map((t) => ({ ...t, id: `tpl:${t.id}` })) };
}
export function getAircraft(userId: number, id: string): AircraftProfile | null {
  if (id.startsWith("tpl:")) { const t = getTemplate(id.slice(4)); return t ? { ...t, id } : null; }
  const row = userDb().prepare("SELECT json FROM aircraft WHERE id=? AND user_id=?").get(id, userId) as { json: string } | undefined;
  return row ? JSON.parse(row.json) : null;
}
export function saveAircraft(userId: number, a: AircraftProfile): AircraftProfile {
  if (!a.id || a.id.startsWith("tpl:")) a = { ...a, id: newId("ac") };
  userDb().prepare("INSERT INTO aircraft VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at WHERE aircraft.user_id=excluded.user_id")
    .run(a.id, userId, JSON.stringify(a), now());
  return a;
}
export function deleteAircraft(userId: number, id: string) { userDb().prepare("DELETE FROM aircraft WHERE id=? AND user_id=?").run(id, userId); }

// ---------- plans
export interface PlanRecord { id: string; title: string; input: FlightPlanInput; result: PlanResult | null; createdAt: string; updatedAt: string; }
const toPlan = (r: { id: string; title: string; json: string; result_json: string | null; created_at: string; updated_at: string }): PlanRecord =>
  ({ id: r.id, title: r.title, input: JSON.parse(r.json), result: r.result_json ? JSON.parse(r.result_json) : null, createdAt: r.created_at, updatedAt: r.updated_at });

export function listPlans(userId: number) {
  return (userDb().prepare("SELECT id, title, json, NULL as result_json, created_at, updated_at FROM plans WHERE user_id=? ORDER BY updated_at DESC").all(userId) as Parameters<typeof toPlan>[0][]).map(toPlan);
}
export function getPlan(userId: number, id: string): PlanRecord | null {
  const r = userDb().prepare("SELECT * FROM plans WHERE id=? AND user_id=?").get(id, userId) as Parameters<typeof toPlan>[0] | undefined;
  return r ? toPlan(r) : null;
}
export function savePlan(userId: number, input: FlightPlanInput, result: PlanResult | null): PlanRecord {
  const id = input.id && getPlan(userId, input.id) ? input.id : newId("fp");
  const title = input.title?.trim() || `${input.callsign || input.flightNumber || "Flight"} ${input.departure}–${input.destination}`;
  const t = now();
  const inp = { ...input, id, title };
  userDb().prepare(`INSERT INTO plans VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, json=excluded.json, result_json=excluded.result_json, updated_at=excluded.updated_at`)
    .run(id, userId, title, JSON.stringify(inp), result ? JSON.stringify(result) : null, t, t);
  return getPlan(userId, id)!;
}
export function deletePlan(userId: number, id: string) { userDb().prepare("DELETE FROM plans WHERE id=? AND user_id=?").run(id, userId); }
export function activePlan(userId: number): PlanRecord | null {
  const s = getSettings(userId);
  return s.activePlanId ? getPlan(userId, s.activePlanId) : null;
}

// ---------- logbook
export function listLog(userId: number): LogEntry[] {
  return (userDb().prepare("SELECT json FROM logbook WHERE user_id=? ORDER BY flight_date DESC, created_at DESC").all(userId) as { json: string }[]).map((r) => JSON.parse(r.json));
}
export function saveLog(userId: number, e: LogEntry): LogEntry {
  const entry = { ...e, id: e.id || newId("log") };
  userDb().prepare("INSERT INTO logbook VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, flight_date=excluded.flight_date WHERE logbook.user_id=excluded.user_id")
    .run(entry.id, userId, JSON.stringify(entry), entry.date, now());
  return entry;
}
export function deleteLog(userId: number, id: string) { userDb().prepare("DELETE FROM logbook WHERE id=? AND user_id=?").run(id, userId); }

// ---------- tracking
export function getTracking(userId: number): TrackingState | null {
  const r = userDb().prepare("SELECT json FROM tracking WHERE user_id=?").get(userId) as { json: string } | undefined;
  return r ? JSON.parse(r.json) : null;
}
export function saveTracking(userId: number, s: TrackingState) {
  userDb().prepare("INSERT INTO tracking VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at").run(userId, JSON.stringify(s), now());
}
