import type { FlightPlanInput, PlanResult } from "./plan/types";
export interface PlanRecordDTO { id: string; title: string; input: FlightPlanInput; result: PlanResult | null; createdAt: string; updatedAt: string; }
export interface StatusDTO {
  nav: {
    ourairports: { builtAt: string; counts: { airports: number; runways: number; navaids: number } } | null;
    navdata: { importedAt: string; cycle: string | null; source: string | null; copyright: string | null; counts: { fixes: number; navaids: number; airwaySegments: number; procedureAirports: number } | null } | null;
  };
  providers: Record<string, { name: string; auth: string; configured: boolean; ok?: boolean; ms?: number; error?: string }>;
  serverTime: string;
}
