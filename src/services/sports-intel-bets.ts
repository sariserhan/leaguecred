import { serverEnv } from "@/lib/env";
import { american } from "@/services/sports-intel-live";
import { sportsIntelClient } from "@/services/sports-intel-dashboard";

/**
 * A bet the owner placed at a sportsbook (BetMGM) or traded on an exchange (Kalshi, Polymarket),
 * saved from the Sports Intel page's Build a slip tab so that project's closing-line report and its
 * My bets tab can score it. Each leg is kept at the price typed, as the book showed it (American odds
 * such as +120 or -450, or an exchange's price in cents such as 72¢), beside the DraftKings price and
 * chance the page had. The decimal price, and an exchange's price after its fee, are worked out here
 * from what was typed, never taken from the page. The row goes into Sports Intel's placed_bets table, which LeagueCred's login there may
 * add to and never read; LeagueCred's own data is not involved.
 */
/** The fee rates the page may use per exchange: taker, then maker (the page's BOOKS). */
// Polymarket US: 0.11 for app takers at the lowest volume tier (0.05 was the international rate).
const EXCHANGES: Record<string, number[]> = { kalshi: [0.07, 0.0175], polymarket: [0.11, 0.05, 0] };
const BOOKS = new Set(["betmgm", "draftkings", "other", ...Object.keys(EXCHANGES)]);
const CENTS = /^(\d{1,2}(?:\.\d)?)¢$/;
const SPORTS = new Set(["soccer", "basketball", "hockey", "football", "baseball"]);
const MARKETS = new Set(["winner", "double_chance", "handicap", "total", "btts"]);
const SIDES = new Set(["home", "draw", "away", "over", "under", "yes", "no"]);
const US = /^([+-]\d{3,6}|EVEN)$/;
export const MAX_LEGS = 40;

export type PlacedLeg = {
  id: string; sport: string; league: string; kickoff: string; home: string; away: string;
  market: string; side: string; line: number | null; pick: string;
  /** The price as typed: American at a sportsbook, cents at an exchange. */
  shown: string; price: number; net: number;
  fee_rate?: number; spent?: number | null; fee_paid?: number | null; maker?: boolean;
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
  const rates = EXCHANGES[b.book];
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
    const priced = rates ? exchangeLeg(l, rates) : bookLeg(l);
    if (!priced) return null;
    const dk = l.dk as Record<string, unknown> | null | undefined;
    const dkPrice = dk ? finite(dk.price, 1, 1000) : null; const dkChance = dk ? finite(dk.chance, 0, 1) : null;
    if (dk && (dkPrice === null || dkChance === null)) return null;
    legs.push({ id, sport: l.sport, league, kickoff, home, away, market: l.market, side: l.side, line: (l.line as number | null), pick,
      ...priced, dk: dk ? { price: dkPrice!, chance: dkChance!, estimated: dk.estimated === true } : null });
  }
  let slip: string | null = null;
  if (rates && ((b.slip_american ?? null) !== null || (b.stake ?? null) !== null)) return null;
  if (b.slip_american !== null && b.slip_american !== undefined) {
    if (typeof b.slip_american !== "string" || !US.test(b.slip_american) || Math.abs(Number(b.slip_american.replace("EVEN", "100"))) < 100) return null;
    slip = b.slip_american;
  }
  const stake = b.stake === null || b.stake === undefined ? null : finite(b.stake, 0, 1e6);
  if (b.stake !== null && b.stake !== undefined && stake === null) return null;
  return { book: b.book, slip_american: slip, slip_price: slip ? decimal(slip) : null, stake, legs };
}

/** A sportsbook leg: American odds, its decimal, and no fee. */
function bookLeg(l: Record<string, unknown>) {
  if (typeof l.shown !== "string" || !US.test(l.shown) || Math.abs(Number(l.shown.replace("EVEN", "100"))) < 100) return null;
  const price = decimal(l.shown);
  return { shown: l.shown, price, net: price };
}

/** An exchange leg: its price in cents, its decimal, and the decimal after the fee (exact from the fill when given). */
function exchangeLeg(l: Record<string, unknown>, rates: number[]) {
  const m = typeof l.shown === "string" ? CENTS.exec(l.shown) : null;
  const c = m ? Number(m[1]) : NaN;
  if (!(c >= 1 && c <= 99) || typeof l.fee_rate !== "number" || !rates.includes(l.fee_rate)) return null;
  const amount = (v: unknown) => (v === null || v === undefined ? null : typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e6 ? v : NaN);
  const spent = amount(l.spent); const fee = amount(l.fee_paid);
  if (Number.isNaN(spent) || Number.isNaN(fee)) return null;
  const p = c / 100;
  const net = spent && spent > 0 && fee !== null ? spent / p / (spent + fee) : 1 / (p + l.fee_rate * p * (1 - p));
  return { shown: l.shown as string, price: Number((1 / p).toFixed(4)), net: Number(net.toFixed(4)), fee_rate: l.fee_rate, spent, fee_paid: fee, maker: l.maker === true };
}

/**
 * Saves the bet in Sports Intel's database; null when that database is not configured. The row is
 * not asked back (no `returning`): returning a column reads it, and this login may only insert.
 */
export async function savePlacedBet(bet: PlacedBet, url = serverEnv.sportsIntelDashboardUrl) {
  if (!url) return null;
  const sql = sportsIntelClient(url);
  await sql`
    insert into placed_bets (book, slip_american, slip_price, stake, legs)
    values (${bet.book}, ${bet.slip_american}, ${bet.slip_price}, ${bet.stake}, ${sql.json(bet.legs)})`;
  return { placedAt: new Date().toISOString() };
}
