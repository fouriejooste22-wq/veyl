import { handler } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { procedureDetail } from "@/lib/server/nav";
export const GET = handler(async (req: Request, ctx: { params: Promise<{ icao: string }> }) => {
  await requireUser();
  const { icao } = await ctx.params;
  const sp = new URL(req.url).searchParams;
  return { legs: procedureDetail(icao.toUpperCase(), sp.get("kind") ?? "", sp.get("name") ?? "") };
});
