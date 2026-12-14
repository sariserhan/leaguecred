import { serverEnv } from "@/lib/env";
import { sportsIntelClient } from "@/services/sports-intel-dashboard";

/**
 * The owner's rules for Sports Intel's paper bettors, set on the page's Simulation tab: the smallest
 * stake a bettor may place and the smallest payout (as a multiple of the stake) any slip must have.
 * Each save adds a row to Sports Intel's bettor_settings table, which LeagueCred's login there may
 * add to and never read; that project's next daily run takes the newest row.
 */
export const LIMITS = { minStake: [1, 100], minPayout: [1.01, 100] } as const;
export type BettorSettings = { minStake: number; minPayout: number };

const within = (value: unknown, [lo, hi]: readonly [number, number]) =>
  typeof value === "number" && Number.isFinite(value) && value >= lo && value <= hi ? value : null;

/** The two rules, rounded the way the page shows them (stake to 50 cents, payout to 0.01), or null if either is out of range. */
export function parseBettorSettings(body: unknown): BettorSettings | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const stake = within(b.minStake, LIMITS.minStake);
  const payout = within(b.minPayout, LIMITS.minPayout);
  if (stake === null || payout === null) return null;
  return { minStake: Math.round(stake * 2) / 2, minPayout: Math.round(payout * 100) / 100 };
}

export async function saveBettorSettings(settings: BettorSettings, url = serverEnv.sportsIntelDashboardUrl) {
  if (!url) return null;
  const sql = sportsIntelClient(url);
  await sql`insert into bettor_settings (min_stake, min_payout) values (${settings.minStake}, ${settings.minPayout})`;
  return { ...settings, setAt: new Date().toISOString() };
}
