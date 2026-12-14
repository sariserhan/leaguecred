import type postgres from "postgres";

/**
 * The leagues kept only for the Sports Intel tabs (leagues.sports_intel_only): synced and read
 * there, never shown on the public site. Production got them from migration 0040; a fresh database
 * migrates before its countries exist, so the seed adds them here. Only where the country exists.
 */
export const SPORTS_INTEL_LEAGUES = [
  { code: "ita.2", country: "IT", name: "Serie B", slug: "serie-b", shortName: "SB" },
  { code: "esp.2", country: "ES", name: "LaLiga 2", slug: "laliga-2", shortName: "LL2" },
  { code: "ger.2", country: "DE", name: "2. Bundesliga", slug: "2-bundesliga", shortName: "BL2" },
  { code: "fra.2", country: "FR", name: "Ligue 2", slug: "ligue-2", shortName: "L2" },
  { code: "eng.3", country: "GB", name: "EFL League One", slug: "efl-league-one", shortName: "L1" },
] as const;

export async function seedSportsIntelLeagues(sql: postgres.TransactionSql) {
  for (const l of SPORTS_INTEL_LEAGUES) {
    await sql`
      insert into leagues (provider, provider_external_id, country_id, name, slug, short_name, region, sport, enabled, sports_intel_only, priority)
      select 'espn-web', ${l.code}, c.id, ${l.name}, ${l.slug}, ${l.shortName}, 'Europe', 'football', false, true, 0
      from countries c where c.code = ${l.country}
      on conflict (slug) do update set sports_intel_only = true, updated_at = now()`;
    await sql`
      insert into seasons (league_id, provider_season, name, start_date, end_date, is_current)
      select l.id, '2026', '2026/27', '2026-07-01', '2027-06-30', true from leagues l where l.slug = ${l.slug}
      on conflict (league_id, provider_season) do nothing`;
  }
}
