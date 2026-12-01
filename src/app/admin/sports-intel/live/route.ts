import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { parseLiveRequest, readLiveGames } from "@/services/sports-intel-live";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel page's Evaluate button: current status, prices and absences of the games on one slip.
// Authorization runs first, so a member reaches nothing; only the page itself, on this site, may ask.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const games = parseLiveRequest(await request.json().catch(() => null));
  if (!games) return Response.json({ error: "Send up to 40 games, each with an id, a sport and a league." }, { status: 400, headers: NO_STORE });

  return Response.json(await readLiveGames(games), { headers: NO_STORE });
}
