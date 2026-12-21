"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import type { PlanRecordDTO } from "@/lib/dto";
import type { AircraftProfile } from "@/lib/aircraft/types";

interface Ctx { plan: PlanRecordDTO | null; aircraft: AircraftProfile | null; loading: boolean; refresh: () => Promise<void>; }
const C = createContext<Ctx>({ plan: null, aircraft: null, loading: true, refresh: async () => {} });

export function ActivePlanProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ plan: PlanRecordDTO | null; aircraft: AircraftProfile | null }>({ plan: null, aircraft: null });
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { setState(await api<{ plan: PlanRecordDTO | null; aircraft: AircraftProfile | null }>("/api/plans/active")); } catch { /* shown elsewhere */ } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return <C.Provider value={{ ...state, loading, refresh }}>{children}</C.Provider>;
}
export const useActivePlan = () => useContext(C);
