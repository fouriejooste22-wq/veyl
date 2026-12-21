import { handler, body } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { getSettings, saveSettings } from "@/lib/server/store";
import type { UserSettings } from "@/lib/settings";
export const GET = handler(async () => {
  const u = await requireUser();
  return { settings: getSettings(u.id), user: { name: u.name, email: u.email } };
});
export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const { settings } = await body<{ settings: Partial<UserSettings> }>(req);
  const allowed: (keyof UserSettings)[] = ["massUnit", "simbriefUsername", "defaultAircraftId", "fuelPolicy", "showMagnetic", "mapBasemap", "platform"];
  const clean = Object.fromEntries(Object.entries(settings ?? {}).filter(([k]) => allowed.includes(k as keyof UserSettings)));
  return { settings: saveSettings(u.id, clean) };
});
