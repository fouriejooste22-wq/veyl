import { handler } from "@/lib/server/api";
import { HttpError, requireUser } from "@/lib/server/auth";
import { navDb } from "@/lib/server/db";
import { importXplaneNavdata, type ImportFile } from "@/lib/navdata/importer";

export const maxDuration = 300;

/** multipart/form-data with files (earth_fix.dat, earth_nav.dat, earth_awy.dat, CIFP/*.dat) and `label`. */
export const POST = handler(async (req: Request) => {
  await requireUser();
  const form = await req.formData();
  const files: ImportFile[] = [];
  for (const [k, v] of form.entries()) {
    if (k !== "files" || typeof v === "string") continue;
    const name = (v as File).name;
    if (!/\.dat$/i.test(name)) continue;
    files.push({ name: (form.get(`path:${name}`) as string) || name, text: Buffer.from(await (v as File).arrayBuffer()).toString("latin1") });
  }
  if (!files.length) throw new HttpError(400, "No .dat files received.");
  const label = String(form.get("label") || "X-Plane format nav data (uploaded)").slice(0, 120);
  return { report: importXplaneNavdata(navDb(), files, label) };
});
