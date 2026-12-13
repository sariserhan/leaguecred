import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { MAX_DAYS, MAX_LEAGUES, parseDayRequest, readDay } from "@/services/sports-intel-matches";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel page's Scores tab: every game of one day in the page's leagues, from ESPN's
// scoreboards. Authorization runs first, so a member reaches nothing; only the page itself, on this
// site, may ask.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const day = parseDayRequest(await request.json().catch(() => null));
  if (!day) return Response.json({ error: `Send a date (YYYYMMDD) within ${MAX_DAYS} days of today and up to ${MAX_LEAGUES} leagues, each a sport and a league.` }, { status: 400, headers: NO_STORE });

  return Response.json(await readDay(day.date, day.leagues), { headers: NO_STORE });
}
