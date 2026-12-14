import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { parseTeamRequest, readTeam } from "@/services/sports-intel-leagues";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel page's Teams tab: one of LeagueCred's clubs, with its record, place in the
// table, games, squad and ESPN news. Admin only, same origin, nothing stored.
export async function POST(request: Request) {
  await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const asked = parseTeamRequest(await request.json().catch(() => null));
  if (!asked) return Response.json({ error: "Send a club by its slug." }, { status: 400, headers: NO_STORE });

  const view = await readTeam(asked.slug);
  if (!view) return Response.json({ error: "No club has that slug." }, { status: 404, headers: NO_STORE });
  return Response.json(view, { headers: NO_STORE });
}
