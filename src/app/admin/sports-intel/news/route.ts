import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { MAX_NEWS_LEAGUES, parseNewsRequest, readNews } from "@/services/sports-intel-matches";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel Scores tab's Latest news: ESPN's news feeds for a few leagues, newest first.
// Admin only, same origin, nothing stored.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const leagues = parseNewsRequest(await request.json().catch(() => null));
  if (!leagues) return Response.json({ error: `Send up to ${MAX_NEWS_LEAGUES} leagues, each a sport and a league.` }, { status: 400, headers: NO_STORE });

  return Response.json(await readNews(leagues), { headers: NO_STORE });
}
