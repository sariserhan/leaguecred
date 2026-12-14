import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { parseLeagueRequest, readLeague, readLeagues, readTopWeek } from "@/services/sports-intel-leagues";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel page's Leagues tab: LeagueCred's competitions, or one of them with its table,
// fixtures, leaders, news and clubs; or, for the Top 3 tab, each league's top three and their
// week. Authorization runs first; only the page itself, on this site, may ask.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const asked = parseLeagueRequest(await request.json().catch(() => null));
  if (!asked) return Response.json({ error: "Send a league LeagueCred follows, by its slug, or none for the list." }, { status: 400, headers: NO_STORE });
  if (asked.top) return Response.json(await readTopWeek(), { headers: NO_STORE });
  if (!asked.slug) return Response.json({ leagues: await readLeagues() }, { headers: NO_STORE });

  const view = await readLeague(asked.slug);
  if (!view) return Response.json({ error: "That league is not enabled." }, { status: 404, headers: NO_STORE });
  return Response.json(view, { headers: NO_STORE });
}
