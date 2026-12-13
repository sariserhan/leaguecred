import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { parseMatchRequest, readMatch } from "@/services/sports-intel-matches";

const NO_STORE = { "Cache-Control": "private, no-store" };

// One game opened on the Sports Intel page's Scores tab: ESPN's summary of it (events, commentary,
// statistics, line-ups, TV and the rest), reduced to what the page shows. Admin only, same origin.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const game = parseMatchRequest(await request.json().catch(() => null));
  if (!game) return Response.json({ error: "Send a game: its sport, league and ESPN id." }, { status: 400, headers: NO_STORE });

  const detail = await readMatch(game.sport, game.league, game.id);
  if (!detail) return Response.json({ error: "ESPN did not answer; try again in a minute." }, { status: 502, headers: NO_STORE });
  return Response.json(detail, { headers: NO_STORE });
}
