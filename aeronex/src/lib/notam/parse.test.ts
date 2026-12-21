import { describe, it, expect } from "vitest";
import { parseIcaoNotam, parseNotamTime, splitNotams, isActive } from "./parse";

// Format example modelled on ICAO Doc 8126 layout; content is illustrative test text, not a real NOTAM.
const SAMPLE = `(A0001/26 NOTAMN
Q) XXXX/QMRLC/IV/NBO/A/000/999/0000N00000E005
A) XTST B) 2601011200 C) 2601021800 EST
D) DAILY 1200-1800
E) RWY 09/27 CLSD DUE TO WIP)`;

describe("NOTAM parsing", () => {
  it("parses ICAO fields and categorises a runway closure", () => {
    const n = parseIcaoNotam(SAMPLE);
    expect(n.id).toBe("A0001/26");
    expect(n.type).toBe("NEW");
    expect(n.location).toBe("XTST");
    expect(n.qcode).toBe("QMRLC");
    expect(n.category).toBe("RUNWAY");
    expect(n.severity).toBe("critical");
    expect(n.start).toBe("2026-01-01T12:00:00.000Z");
    expect(n.endEstimated).toBe(true);
    expect(n.schedule).toBe("DAILY 1200-1800");
    expect(n.text).toBe("RWY 09/27 CLSD DUE TO WIP");
    expect(isActive(n, new Date("2026-01-02T00:00:00Z"))).toBe(true);
    expect(isActive(n, new Date("2026-02-01T00:00:00Z"))).toBe(false);
  });
  it("free text fallback categorisation", () => {
    const n = parseIcaoNotam("TWY B CLSD BTN TWY A AND TWY C");
    expect(n.category).toBe("TAXIWAY");
    expect(n.severity).toBe("caution");
  });
  it("time + split", () => {
    expect(parseNotamTime("2612311200")).toBe("2026-12-31T12:00:00.000Z");
    expect(splitNotams(SAMPLE + "\n\n" + SAMPLE.replace("A0001", "A0002"))).toHaveLength(2);
  });
});
