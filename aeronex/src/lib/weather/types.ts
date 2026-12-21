export interface DataStamp {
  source: string;
  /** When AERONEX fetched/cached it (ISO) */
  fetchedAt: string;
  /** true when served from cache after a failed refresh */
  stale?: boolean;
}

export interface CloudLayer { cover: string; baseFt: number | null; type?: string | null; }

export interface Metar {
  station: string;
  name: string | null;
  observed: string | null; // ISO
  raw: string;
  tempC: number | null;
  dewpointC: number | null;
  windDir: number | "VRB" | null;
  windKt: number | null;
  gustKt: number | null;
  visibility: string | null; // statute miles as reported by AWC ("10+", "6", "1/2")
  visibilityM: number | null;
  qnhHpa: number | null;
  wx: string | null;
  clouds: CloudLayer[];
  ceilingFt: number | null;
  flightCategory: "VFR" | "MVFR" | "IFR" | "LIFR" | null;
  lat: number | null;
  lon: number | null;
}

export interface TafPeriod {
  from: string | null; to: string | null; change: string | null; probability: number | null;
  windDir: number | "VRB" | null; windKt: number | null; gustKt: number | null; visibility: string | null; wx: string | null; clouds: CloudLayer[];
}
export interface Taf {
  station: string; issued: string | null; validFrom: string | null; validTo: string | null; raw: string; periods: TafPeriod[];
}

export interface Sigmet {
  id: string; kind: "SIGMET" | "AIRMET" | "G-AIRMET" | string; hazard: string; qualifier: string | null; fir: string | null;
  validFrom: string | null; validTo: string | null; baseFt: number | null; topFt: number | null;
  raw: string; coords: [number, number][]; // [lon, lat]
}

export interface Pirep {
  id: string; observed: string | null; aircraft: string | null; altitudeFt: number | null; lat: number; lon: number;
  turbulence: string | null; icing: string | null; raw: string;
}

export interface UpperWindPoint {
  lat: number; lon: number;
  /** pressure altitude ft */
  altitudeFt: number;
  fromDeg: number; speedKt: number; tempC: number; isaDevC: number;
  validTime: string;
}
