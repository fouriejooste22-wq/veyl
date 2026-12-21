import { handler, body } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { parseIcaoNotam, splitNotams } from "@/lib/notam/parse";
export const POST = handler(async (req: Request) => {
  await requireUser();
  const { text } = await body<{ text: string }>(req);
  return { notams: splitNotams(text ?? "").slice(0, 300).map((t) => parseIcaoNotam(t, "Manual entry (user pasted)")) };
});
