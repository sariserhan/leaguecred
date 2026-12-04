import { sqlClient } from "@/db";

/** A slip holds at most this many legs, the same cap as a placed bet. */
export const MAX_SLIP_LEGS = 40;
/** A leg key as the Sports Intel page builds it: game id, market, side and line ("null" when none). */
const LEG_KEY = /^[A-Za-z0-9_.:-]{1,80}\|[a-z_]{1,20}\|[a-z]{1,10}\|(null|-?\d{1,4}(\.\d{1,3})?)$/;

/** The slip the page sends: {legs: ["id|market|side|line", ...]}. Null when it is not one. */
export function parseSlip(body: unknown): string[] | null {
  if (!body || typeof body !== "object") return null;
  const legs = (body as { legs?: unknown }).legs;
  if (!Array.isArray(legs) || legs.length > MAX_SLIP_LEGS) return null;
  if (!legs.every((leg) => typeof leg === "string" && LEG_KEY.test(leg))) return null;
  return [...new Set(legs as string[])];
}

export type SavedSlip = { legs: string[]; updatedAt: string | null };

export async function loadSlip(userId: string, sql = sqlClient): Promise<SavedSlip> {
  const [row] = await sql<Array<{ legs: string[] | string; updated_at: Date | string }>>`
    select legs, updated_at from sports_intel_slips where user_id = ${userId}`;
  // The site's client hands jsonb back as text, so it is parsed here.
  return row ? { legs: typeof row.legs === "string" ? (JSON.parse(row.legs) as string[]) : row.legs, updatedAt: new Date(row.updated_at).toISOString() } : { legs: [], updatedAt: null };
}

export async function saveSlip(userId: string, legs: string[], sql = sqlClient): Promise<SavedSlip> {
  const [row] = await sql<Array<{ updated_at: Date | string }>>`
    insert into sports_intel_slips (user_id, legs, updated_at) values (${userId}, ${JSON.stringify(legs)}::jsonb, now())
    on conflict (user_id) do update set legs = excluded.legs, updated_at = now()
    returning updated_at`;
  return { legs, updatedAt: new Date(row.updated_at).toISOString() };
}
