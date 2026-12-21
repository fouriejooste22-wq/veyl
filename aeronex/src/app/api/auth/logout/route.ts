import { handler } from "@/lib/server/api";
import { endSession } from "@/lib/server/auth";
export const POST = handler(async () => { await endSession(); return { ok: true }; });
