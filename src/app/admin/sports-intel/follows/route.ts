import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { addFollow, listFollows, parseFollow, parseResults, recordResults, stopFollow } from "@/services/sports-intel-follows";

const NO_STORE = { "Cache-Control": "private, no-store" };
const failed = (what: string, error: unknown) => {
  console.error(`sports-intel follows not ${what}`, error instanceof Error ? error.message : error);
  return Response.json({ error: `The follows could not be ${what}.` }, { status: 502, headers: NO_STORE });
};

// The Sports Intel page's Following tab: slips the admin follows, kept per admin.
// Authorization runs first, so a member reaches nothing.
export async function GET() {
  const viewer = await requireAdmin();
  try {
    return Response.json({ follows: await listFollows(viewer.id) }, { headers: NO_STORE });
  } catch (error) {
    return failed("read", error);
  }
}

// Following a slip changes data, so only the page itself, on this site, may send it.
export async function POST(request: Request) {
  const viewer = await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });
  const follow = parseFollow(await request.json().catch(() => null));
  if (!follow) return Response.json({ error: "Send {source, title, legs: [...]}: a slip from the page." }, { status: 400, headers: NO_STORE });
  try {
    return Response.json({ follow: await addFollow(viewer.id, follow) }, { headers: NO_STORE });
  } catch (error) {
    return failed("saved", error);
  }
}

// Settled legs, as the page read them from ESPN: {id, results: {legKey: {state, score}}}.
export async function PATCH(request: Request) {
  const viewer = await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });
  const body = parseResults(await request.json().catch(() => null));
  if (!body) return Response.json({ error: "Send {id, results}: settled legs from the page." }, { status: 400, headers: NO_STORE });
  try {
    const ok = await recordResults(viewer.id, body.id, body.results);
    return Response.json({ ok }, { status: ok ? 200 : 404, headers: NO_STORE });
  } catch (error) {
    return failed("saved", error);
  }
}

// Stop following: {id}.
export async function DELETE(request: Request) {
  const viewer = await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  if (!id) return Response.json({ error: "Send {id}." }, { status: 400, headers: NO_STORE });
  try {
    const ok = await stopFollow(viewer.id, id);
    return Response.json({ ok }, { status: ok ? 200 : 404, headers: NO_STORE });
  } catch (error) {
    return failed("saved", error);
  }
}
