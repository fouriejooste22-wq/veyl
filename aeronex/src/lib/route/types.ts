export type PointKind = "AIRPORT" | "FIX" | "VOR" | "VOR-DME" | "VORTAC" | "NDB" | "NDB-DME" | "DME" | "TACAN" | "LATLON" | "RUNWAY" | string;

export interface NavCandidate {
  ident: string;
  kind: PointKind;
  name: string | null;
  lat: number;
  lon: number;
  region: string | null;
  source: "ourairports" | "navdata";
  freq?: string | null;
}

export interface RoutePoint {
  ident: string;
  kind: PointKind;
  name?: string | null;
  lat: number;
  lon: number;
  region?: string | null;
  /** How this point is reached: DCT, airway name, SID/STAR/APPCH name */
  via: string;
  /** Segment role */
  segment: "DEP" | "SID" | "ENR" | "STAR" | "APPCH" | "ARR";
  source: string;
  altConstraint?: string;
  speedConstraint?: string;
}

export interface RouteIssue {
  level: "error" | "warning" | "info";
  token?: string;
  message: string;
}

export interface AirwaySegment {
  airway: string;
  fromIdent: string; fromRegion: string | null; fromLat: number; fromLon: number;
  toIdent: string; toRegion: string | null; toLat: number; toLon: number;
  direction: string; level: string; baseFl: number | null; topFl: number | null;
}

export interface ProcLeg {
  kind: "SID" | "STAR" | "APPCH";
  name: string; transition: string; routeType: string; seq: number;
  fix: string | null; fixRegion: string | null; pathTerm: string;
  altDesc: string; alt1: string; alt2: string; speed: string;
}

export interface NavLookup {
  airport(icao: string): (NavCandidate & { elevFt: number | null }) | null;
  candidates(ident: string): NavCandidate[];
  airwaySegments(airway: string): AirwaySegment[];
  procedureLegs(airport: string, kind: ProcLeg["kind"], name: string): ProcLeg[];
  procedureNames(airport: string, kind: ProcLeg["kind"]): string[];
  hasNavdata(): boolean;
}

export interface RouteRequest {
  departure: string;
  destination: string;
  route: string;
  sid?: string | null;
  sidTransition?: string | null;
  departureRunway?: string | null;
  star?: string | null;
  starTransition?: string | null;
  approach?: string | null;
  approachTransition?: string | null;
  arrivalRunway?: string | null;
}

export interface ResolvedRoute {
  points: RoutePoint[];
  issues: RouteIssue[];
  /** Normalised ICAO route string (item 15 style) */
  routeString: string;
  distanceNm: number;
  directDistanceNm: number;
}
