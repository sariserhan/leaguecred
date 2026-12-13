import { sqlClient } from "@/db";

/** A followed slip holds at most this many legs, the same cap as the slip and a placed bet. */
export const MAX_FOLLOW_LEGS = 40;
/** The Following tab shows follows from this many days back; older ones are kept, not shown. */
export const FOLLOW_DAYS = 45;

/** A leg key as the Sports Intel page builds it: game id, market, side and line ("null" when none). */
const LEG_KEY = /^[A-Za-z0-9_.:-]{1,80}\|[a-z_]{1,20}\|[a-z]{1,10}\|(null|-?\d{1,4}(\.\d{1,3})?)$/;
const SOURCES = new Set(["picks", "model"]);
const STATES = new Set(["won", "lost", "void"]);

/** One leg as the page sends it: enough to show and settle it after its game leaves the board. */
export type FollowLeg = {
  k: string; sport: string; competition: string; kickoff: string; home: string; away: string;
  m: string; s: string; l: number | null; t: string; price: number | null; chance: number | null;
};
export type FollowResult = { state: "won" | "lost" | "void"; score: string };
export type Follow = { id: string; source: string; title: string; legs: FollowLeg[]; results: Record<string, FollowResult>; followedAt: string };

const text = (v: unknown, max: number) => (typeof v === "string" && v.length >= 1 && v.length <= max ? v : null);
const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

function parseLeg(raw: unknown): FollowLeg | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const k = text(r.k, 120);
  const kickoff = text(r.kickoff, 40);
  if (!k || !LEG_KEY.test(k) || !kickoff || Number.isNaN(Date.parse(kickoff))) return null;
  const [, m, s, line] = k.split("|");
  const leg: FollowLeg = {
    k, sport: text(r.sport, 40) ?? "", competition: text(r.competition, 60) ?? "", kickoff: new Date(kickoff).toISOString(),
    home: text(r.home, 80) ?? "", away: text(r.away, 80) ?? "", m: m!, s: s!, l: line === "null" ? null : Number(line),
    t: text(r.t, 120) ?? "", price: num(r.price, 1, 1000), chance: num(r.chance, 0, 1),
  };
  return leg.sport && leg.competition && leg.home && leg.away && leg.t ? leg : null;
}

/** A slip to follow: {source, title, legs: [...]}. Null when it is not one. */
export function parseFollow(body: unknown): { source: string; title: string; legs: FollowLeg[] } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const source = text(b.source, 10);
  const title = text(b.title, 120);
  if (!source || !SOURCES.has(source) || !title || !Array.isArray(b.legs) || b.legs.length < 1 || b.legs.length > MAX_FOLLOW_LEGS) return null;
  const legs = b.legs.map(parseLeg);
  if (legs.some((leg) => !leg)) return null;
  const unique = [...new Map((legs as FollowLeg[]).map((leg) => [leg.k, leg])).values()];
  return { source, title, legs: unique };
}

/** Settled legs the page reports: {id, results: {legKey: {state, score}}}. Null when it is not that. */
export function parseResults(body: unknown): { id: string; results: Record<string, FollowResult> } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const id = text(b.id, 40);
  if (!id || !/^[0-9a-f-]{36}$/.test(id) || !b.results || typeof b.results !== "object" || Array.isArray(b.results)) return null;
  const entries = Object.entries(b.results as Record<string, unknown>);
  if (entries.length < 1 || entries.length > MAX_FOLLOW_LEGS) return null;
  const out: Record<string, FollowResult> = {};
  for (const [k, v] of entries) {
    const r = v as Record<string, unknown> | null;
    const score = r && text(r.score, 20);
    if (!LEG_KEY.test(k) || !r || typeof r.state !== "string" || !STATES.has(r.state) || !score || !/^\d{1,3}-\d{1,3}$/.test(score)) return null;
    out[k] = { state: r.state as FollowResult["state"], score };
  }
  return { id, results: out };
}

type Row = { id: string; source: string; title: string; legs: unknown; results: unknown; followed_at: Date | string };
// The site's client hands jsonb back as text, so it is parsed here.
const json = <T>(v: unknown): T => (typeof v === "string" ? (JSON.parse(v) as T) : (v as T));
const toFollow = (row: Row): Follow => ({
  id: row.id, source: row.source, title: row.title, legs: json<FollowLeg[]>(row.legs), results: json<Record<string, FollowResult>>(row.results),
  followedAt: new Date(row.followed_at).toISOString(),
});

/** The admin's follows still shown, newest first. */
export async function listFollows(userId: string, sql = sqlClient): Promise<Follow[]> {
  const rows = await sql<Row[]>`
    select id, source, title, legs, results, followed_at from sports_intel_follows
    where user_id = ${userId} and stopped_at is null and followed_at >= now() - make_interval(days => ${FOLLOW_DAYS})
    order by followed_at desc`;
  return rows.map(toFollow);
}

/** Follows a slip; following the same legs again while the first is still followed returns the first. */
export async function addFollow(userId: string, follow: { source: string; title: string; legs: FollowLeg[] }, sql = sqlClient): Promise<Follow> {
  const keys = follow.legs.map((leg) => leg.k).sort();
  const same = (await listFollows(userId, sql)).find((f) => JSON.stringify(f.legs.map((leg) => leg.k).sort()) === JSON.stringify(keys));
  if (same) return same;
  const [row] = await sql<Row[]>`
    insert into sports_intel_follows (user_id, source, title, legs) values (${userId}, ${follow.source}, ${follow.title}, ${JSON.stringify(follow.legs)}::jsonb)
    returning id, source, title, legs, results, followed_at`;
  return toFollow(row!);
}

/** Adds settled legs to a follow of this admin's; a leg already settled keeps its first result. */
export async function recordResults(userId: string, id: string, results: Record<string, FollowResult>, sql = sqlClient): Promise<boolean> {
  const rows = await sql`
    update sports_intel_follows set results = ${JSON.stringify(results)}::jsonb || results
    where id = ${id} and user_id = ${userId}`;
  return rows.count === 1;
}

/** Stops following: the row stays, stamped, and leaves the tab. */
export async function stopFollow(userId: string, id: string, sql = sqlClient): Promise<boolean> {
  const rows = await sql`update sports_intel_follows set stopped_at = now() where id = ${id} and user_id = ${userId} and stopped_at is null`;
  return rows.count === 1;
}
