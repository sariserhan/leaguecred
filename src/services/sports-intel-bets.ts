import { serverEnv } from "@/lib/env";
import { american } from "@/services/sports-intel-live";
import { sportsIntelClient } from "@/services/sports-intel-dashboard";

/**
 * A bet the owner placed at their own bookmaker, saved from the Sports Intel page's Build a slip
 * tab so that project's closing-line report can score it. Each leg is kept at the price typed, as
 * the bookmaker showed it (American odds such as +120 or -450), beside the DraftKings price and
 * chance the page had. The decimal price is worked out here from the typed text, never taken from
 * the page. The row goes into Sports Intel's placed_bets table, which LeagueCred's login there may
 * add to and never read; LeagueCred's own data is not involved.
 */
const BOOKS = new Set(["betmgm", "draftkings", "other"]);
const SPORTS = new Set(["soccer", "basketball", "hockey", "football", "baseball"]);
const MARKETS = new Set(["winner", "double_chance", "handicap", "total", "btts"]);
const SIDES = new Set(["home", "draw", "away", "over", "under", "yes", "no"]);
const US = /^([+-]\d{3,6}|EVEN)$/;
export const MAX_LEGS = 40;

export type PlacedLeg = {
  id: string; sport: string; league: string; kickoff: string; home: string; away: string;
  market: string; side: string; line: number | null; pick: string; american: string; price: number;
  dk: { price: number; chance: number; estimated: boolean } | null;
};
export type PlacedBet = { book: string; slip_american: string | null; slip_price: number | null; stake: number | null; legs: PlacedLeg[] };

const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() && value.length <= max ? value.trim() : null);
const decimal = (us: string) => Number(american(us)!.toFixed(4));
const finite = (value: unknown, lo: number, hi: number) => (typeof value === "number" && Number.isFinite(value) && value > lo && value < hi ? value : null);

/** The page's bet checked field by field, or null if anything is missing or out of place. */
export function parsePlacedBet(body: unknown): PlacedBet | null {
  const b = (body ?? {}) as Record<string, unknown>;
  if (typeof b.book !== "string" || !BOOKS.has(b.book)) return null;
  if (!Array.isArray(b.legs) || b.legs.length === 0 || b.legs.length > MAX_LEGS) return null;
  const legs: PlacedLeg[] = [];
  for (const raw of b.legs) {
    const l = (raw ?? {}) as Record<string, unknown>;
    const id = text(l.id, 12); const league = text(l.league, 41); const kickoff = text(l.kickoff, 30);
    const home = text(l.home, 100); const away = text(l.away, 100); const pick = text(l.pick, 160);
    if (!id || !/^\d{1,12}$/.test(id) || !league || !/^[a-z0-9][a-z0-9._-]{0,40}$/.test(league)) return null;
    if (!kickoff || Number.isNaN(Date.parse(kickoff)) || !home || !away || !pick) return null;
    if (typeof l.sport !== "string" || !SPORTS.has(l.sport) || typeof l.market !== "string" || !MARKETS.has(l.market) || typeof l.side !== "string" || !SIDES.has(l.side)) return null;
    if (!(l.line === null || finite(l.line, -1000, 1000) !== null)) return null;
    if (typeof l.american !== "string" || !US.test(l.american) || Math.abs(Number(l.american.replace("EVEN", "100"))) < 100) return null;
    const dk = l.dk as Record<string, unknown> | null | undefined;
    const dkPrice = dk ? finite(dk.price, 1, 1000) : null; const dkChance = dk ? finite(dk.chance, 0, 1) : null;
    if (dk && (dkPrice === null || dkChance === null)) return null;
    legs.push({ id, sport: l.sport, league, kickoff, home, away, market: l.market, side: l.side, line: (l.line as number | null), pick,
      american: l.american, price: decimal(l.american), dk: dk ? { price: dkPrice!, chance: dkChance!, estimated: dk.estimated === true } : null });
  }
  let slip: string | null = null;
  if (b.slip_american !== null && b.slip_american !== undefined) {
    if (typeof b.slip_american !== "string" || !US.test(b.slip_american) || Math.abs(Number(b.slip_american.replace("EVEN", "100"))) < 100) return null;
    slip = b.slip_american;
  }
  const stake = b.stake === null || b.stake === undefined ? null : finite(b.stake, 0, 1e6);
  if (b.stake !== null && b.stake !== undefined && stake === null) return null;
  return { book: b.book, slip_american: slip, slip_price: slip ? decimal(slip) : null, stake, legs };
}

/** Saves the bet in Sports Intel's database; null when that database is not configured. */
export async function savePlacedBet(bet: PlacedBet, url = serverEnv.sportsIntelDashboardUrl) {
  if (!url) return null;
  const sql = sportsIntelClient(url);
  const [row] = await sql<Array<{ id: string; placed_at: Date }>>`
    insert into placed_bets (book, slip_american, slip_price, stake, legs)
    values (${bet.book}, ${bet.slip_american}, ${bet.slip_price}, ${bet.stake}, ${sql.json(bet.legs)})
    returning id::text, placed_at`;
  return { id: row!.id, placedAt: row!.placed_at.toISOString() };
}
