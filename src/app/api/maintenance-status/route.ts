import { connection } from "next/server";
import { getSiteSettings } from "@/services/site-settings";

// Proxy cannot use Next's tagged component cache directly. Expose only the
// public switch, never the settings row, and don't add a second CDN lifetime.
export async function GET() {
  await connection();
  const { maintenanceEnabled } = await getSiteSettings();
  return Response.json(maintenanceEnabled, { headers: { "Cache-Control": "no-store" } });
}
