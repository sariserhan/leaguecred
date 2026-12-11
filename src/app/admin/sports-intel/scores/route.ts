import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { MAX_BOARDS, parseScoresRequest, readScores } from "@/services/sports-intel-scores";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel page's live scores, asked for every 15 minutes while the page is open: ESPN's
// scoreboards for the leagues and days of games that have started and have no result on the page.
// Authorization runs first, so a member reaches nothing; only the page itself, on this site, may ask.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const boards = parseScoresRequest(await request.json().catch(() => null));
  if (!boards) return Response.json({ error: `Send up to ${MAX_BOARDS} scoreboards, each a sport, a league and a day (YYYYMMDD) within four days of today.` }, { status: 400, headers: NO_STORE });

  return Response.json(await readScores(boards), { headers: NO_STORE });
}
