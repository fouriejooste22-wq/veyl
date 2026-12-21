import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { listLog } from "@/lib/server/store";
import { toCsv } from "@/lib/logbook";
export const GET = handler(async (req: Request) => {
  const u = await requireUser();
  const entries = listLog(u.id);
  const csv = new URL(req.url).searchParams.get("format") === "csv";
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv ? toCsv(entries) : JSON.stringify({ format: "aeronex-logbook/1", note: "Simulator logbook — not an official pilot logbook", entries }, null, 2), {
    headers: { "Content-Type": csv ? "text/csv" : "application/json", "Content-Disposition": `attachment; filename="aeronex-sim-logbook-${date}.${csv ? "csv" : "json"}"` },
  });
});
