import { handler } from "@/lib/server/api";
import { requireUser, rotateBridgeToken } from "@/lib/server/auth";
export const POST = handler(async () => ({ token: rotateBridgeToken((await requireUser()).id) }));
