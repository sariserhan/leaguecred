import { requireAdmin } from "@/lib/admin";
import { parsePlacedBet, savePlacedBet } from "@/services/sports-intel-bets";
import { isSameOrigin } from "@/services/sports-intel-dashboard";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel page's "Save as placed" button: a bet placed at the owner's bookmaker, kept for
// that project's closing-line report. Authorization runs first, and only the page itself may send.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const bet = parsePlacedBet(await request.json().catch(() => null));
  if (!bet) return Response.json({ error: "Every leg needs its game, market and the price as the bookmaker shows it, such as +120 or -450." }, { status: 400, headers: NO_STORE });

  try {
    const saved = await savePlacedBet(bet);
    if (!saved) return Response.json({ error: "The Sports Intel database is not configured." }, { status: 503, headers: NO_STORE });
    return Response.json(saved, { status: 201, headers: NO_STORE });
  } catch (error) {
    // Most likely the other database has not had migration 0020 yet, so its table or grant is missing.
    console.error("sports-intel bet not saved", error instanceof Error ? error.message : error);
    return Response.json({ error: "The bet could not be saved. Has Sports Intel's database had migration 0020?" }, { status: 502, headers: NO_STORE });
  }
}
