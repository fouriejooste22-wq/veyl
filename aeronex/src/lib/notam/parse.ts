/** ICAO-format NOTAM parsing and categorisation (ICAO Doc 8126 / PANS-AIM Q-codes). */

export type NotamCategory = "RUNWAY" | "TAXIWAY" | "APRON" | "LIGHTING" | "NAVAID" | "ILS" | "AIRSPACE" | "PROCEDURE" | "COMMS" | "SERVICES" | "OBSTACLE" | "WARNING" | "AERODROME" | "OTHER";

export interface Notam {
  id: string;
  type: "NEW" | "REPLACE" | "CANCEL" | null;
  location: string | null;
  qcode: string | null;
  fir: string | null;
  scope: string | null;
  lowerFl: number | null;
  upperFl: number | null;
  start: string | null; // ISO
  end: string | null; // ISO, null = PERM/unknown
  endEstimated: boolean;
  permanent: boolean;
  schedule: string | null;
  text: string;
  category: NotamCategory;
  /** Closure / unserviceability flag */
  severity: "critical" | "caution" | "info";
  raw: string;
  source: string;
}

const SUBJECT: [RegExp, NotamCategory][] = [
  [/^M[RD]/, "RUNWAY"], [/^MX|^MY/, "TAXIWAY"], [/^M[AKNPS]/, "APRON"], [/^L/, "LIGHTING"],
  [/^I/, "ILS"], [/^N|^G/, "NAVAID"], [/^[AR]/, "AIRSPACE"], [/^P/, "PROCEDURE"], [/^C/, "COMMS"],
  [/^S/, "SERVICES"], [/^O/, "OBSTACLE"], [/^W/, "WARNING"], [/^F/, "AERODROME"],
];

/** YYMMDDhhmm → ISO */
export function parseNotamTime(s: string): string | null {
  const m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(s.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(2000 + +m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function categorise(qcode: string | null, text: string): { category: NotamCategory; severity: Notam["severity"] } {
  let category: NotamCategory = "OTHER";
  const subj = qcode && qcode.length >= 3 ? qcode.slice(1, 3) : null;
  if (subj) for (const [re, c] of SUBJECT) if (re.test(subj)) { category = c; break; }
  const t = text.toUpperCase();
  if (category === "OTHER") {
    if (/\bRWY\b|\bRUNWAY\b/.test(t)) category = "RUNWAY";
    else if (/\bTWY\b|\bTAXIWAY\b/.test(t)) category = "TAXIWAY";
    else if (/\bILS\b|\bLOC\b|\bGP\b|\bGLIDE/.test(t)) category = "ILS";
    else if (/\bVOR\b|\bNDB\b|\bDME\b/.test(t)) category = "NAVAID";
    else if (/\bOBST|\bCRANE\b/.test(t)) category = "OBSTACLE";
  }
  const cond = qcode && qcode.length >= 5 ? qcode.slice(3, 5) : "";
  const closed = /^(LC|AS|AU|AK|CC)$/.test(cond) || /\bCLSD\b|\bCLOSED\b|\bU\/S\b|\bUNSERVICEABLE\b|\bNOT AVBL\b/.test(t);
  const severity: Notam["severity"] = closed && ["RUNWAY", "ILS", "NAVAID", "AERODROME"].includes(category) ? "critical" : closed ? "caution" : "info";
  return { category, severity };
}

/** Parse an ICAO-format NOTAM. Unknown layouts fall back to free text. */
export function parseIcaoNotam(raw: string, source = "Manual entry"): Notam {
  const text = raw.replace(/\r/g, "").trim();
  const id = /^\(?\s*([A-Z]\d{3,4}\/\d{2})/.exec(text)?.[1] ?? /\b([A-Z]\d{3,4}\/\d{2})\b/.exec(text)?.[1] ?? "";
  const typ = /NOTAM([NRC])/.exec(text)?.[1];
  const field = (k: string) => {
    const re = new RegExp(`(?:^|\\s|\\n)${k}\\)\\s*([\\s\\S]*?)(?=(?:\\s|\\n)[A-G]\\)\\s|\\)?\\s*$)`);
    return re.exec(text)?.[1]?.trim() ?? null;
  };
  const q = field("Q");
  const qp = q ? q.split("/").map((x) => x.trim()) : [];
  const A = field("A"), B = field("B"), C = field("C"), D = field("D"), E = field("E");
  const cRaw = C ?? "";
  const permanent = /PERM/.test(cRaw);
  const est = /EST/.test(cRaw);
  const body = (E ?? text).replace(/\)\s*$/, "").trim();
  const { category, severity } = categorise(qp[1] ?? null, body);
  return {
    id: id || `MAN-${Math.abs(hash(text)).toString(36)}`,
    type: typ === "N" ? "NEW" : typ === "R" ? "REPLACE" : typ === "C" ? "CANCEL" : null,
    location: A ? A.split(/\s+/)[0] : null,
    qcode: qp[1] ?? null, fir: qp[0] ?? null, scope: qp[4] ?? null,
    lowerFl: qp[5] && /^\d{3}$/.test(qp[5]) ? Number(qp[5]) : null, upperFl: qp[6] && /^\d{3}$/.test(qp[6]) ? Number(qp[6]) : null,
    start: B ? parseNotamTime(B) : null, end: permanent ? null : parseNotamTime(cRaw), endEstimated: est, permanent,
    schedule: D, text: body, category, severity, raw: text, source,
  };
}

/** Split pasted text containing several NOTAMs. */
export function splitNotams(text: string): string[] {
  const parts = text.split(/\n\s*\n|(?=\(?\b[A-Z]\d{3,4}\/\d{2}\s+NOTAM[NRC])/).map((s) => s.trim()).filter((s) => s.length > 10);
  return parts;
}

export function isActive(n: Notam, at = new Date()): boolean {
  const s = n.start ? new Date(n.start) : null;
  const e = n.end ? new Date(n.end) : null;
  return (!s || s <= at) && (!e || e >= at);
}

function hash(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
