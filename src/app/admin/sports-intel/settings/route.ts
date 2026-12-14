import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { LIMITS, parseBettorSettings, saveBettorSettings } from "@/services/sports-intel-settings";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel Simulation tab's rules form: the paper bettors' minimum stake and minimum payout,
// used from that project's next daily run. Authorization runs first, and only the page itself may send.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const settings = parseBettorSettings(await request.json().catch(() => null));
  if (!settings) {
    const [s, p] = [LIMITS.minStake, LIMITS.minPayout];
    return Response.json({ error: `The minimum stake must be $${s[0]} to $${s[1]} and the minimum payout ${p[0]} to ${p[1]} times the stake.` }, { status: 400, headers: NO_STORE });
  }

  try {
    const saved = await saveBettorSettings(settings);
    if (!saved) return Response.json({ error: "The Sports Intel database is not configured." }, { status: 503, headers: NO_STORE });
    return Response.json(saved, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error("sports-intel settings not saved", error instanceof Error ? error.message : error);
    return Response.json({ error: "The rules could not be saved: Sports Intel's database refused them." }, { status: 502, headers: NO_STORE });
  }
}
