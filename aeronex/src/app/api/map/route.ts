import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { airportsInBbox, navaidsInBbox, airwaysInBbox } from "@/lib/server/nav";

export const GET = handler(async (req: Request) => {
  await requireUser();
  const sp = new URL(req.url).searchParams;
  const b = { west: +sp.get("west")!, south: +sp.get("south")!, east: +sp.get("east")!, north: +sp.get("north")! };
  const zoom = +(sp.get("zoom") ?? 3);
  const layers = new Set((sp.get("layers") ?? "").split(","));
  const out: Record<string, unknown> = {};
  if (layers.has("airports")) out.airports = airportsInBbox(b, zoom);
  if (layers.has("navaids") && zoom >= 4) out.navaids = navaidsInBbox(b, "navaids");
  if (layers.has("fixes") && zoom >= 7) out.fixes = navaidsInBbox(b, "fixes");
  if (layers.has("airways") && zoom >= 4) out.airways = airwaysInBbox(b, (sp.get("awy") as "H" | "L" | "all") ?? "all");
  return out;
});
