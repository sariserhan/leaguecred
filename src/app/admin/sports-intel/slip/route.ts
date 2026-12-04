import { requireAdmin } from "@/lib/admin";
import { isSameOrigin } from "@/services/sports-intel-dashboard";
import { loadSlip, MAX_SLIP_LEGS, parseSlip, saveSlip } from "@/services/sports-intel-slip";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Sports Intel page's slip panel, kept per admin so every device shows the same slip.
// Authorization runs first, so a member reaches nothing.
export async function GET() {
  const viewer = await requireAdmin();
  try {
    return Response.json(await loadSlip(viewer.id), { headers: NO_STORE });
  } catch (error) {
    console.error("sports-intel slip not read", error instanceof Error ? error.message : error);
    return Response.json({ error: "The slip could not be read." }, { status: 502, headers: NO_STORE });
  }
}

// Saving changes data, so only the page itself, on this site, may send it.
export async function PUT(request: Request) {
  const viewer = await requireAdmin();
  if (!isSameOrigin(request.headers)) return Response.json({ error: "Send this from the admin page." }, { status: 403, headers: NO_STORE });

  const legs = parseSlip(await request.json().catch(() => null));
  if (!legs) return Response.json({ error: `Send {legs: [...]}: up to ${MAX_SLIP_LEGS} leg keys from the page.` }, { status: 400, headers: NO_STORE });

  try {
    return Response.json(await saveSlip(viewer.id, legs), { headers: NO_STORE });
  } catch (error) {
    console.error("sports-intel slip not saved", error instanceof Error ? error.message : error);
    return Response.json({ error: "The slip could not be saved." }, { status: 502, headers: NO_STORE });
  }
}
