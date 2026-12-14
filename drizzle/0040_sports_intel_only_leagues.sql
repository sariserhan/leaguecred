-- Leagues kept only for the Sports Intel admin tabs (Leagues, Teams, Top 3): the fixture sync reads
-- them and so does the Sports Intel service, while `enabled` stays false, so none of them appears on
-- the public site. First, the five second divisions ESPN covers (owner's request, 14 Dec 2026);
-- the Turkish 1. Lig is left out because ESPN carries no games or table for it. Inserted only where
-- the league's country exists, as in production; a fresh database gets them from the seed instead
-- (src/db/sports-intel-leagues.ts), which runs after its countries.
ALTER TABLE "leagues" ADD COLUMN IF NOT EXISTS "sports_intel_only" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
INSERT INTO "leagues" ("provider", "provider_external_id", "country_id", "name", "slug", "short_name", "region", "sport", "enabled", "sports_intel_only", "priority")
SELECT 'espn-web', v.code, c.id, v.name, v.slug, v.short_name, 'Europe', 'football', false, true, 0
FROM (VALUES
  ('ita.2', 'IT', 'Serie B', 'serie-b', 'SB'),
  ('esp.2', 'ES', 'LaLiga 2', 'laliga-2', 'LL2'),
  ('ger.2', 'DE', '2. Bundesliga', '2-bundesliga', 'BL2'),
  ('fra.2', 'FR', 'Ligue 2', 'ligue-2', 'L2'),
  ('eng.3', 'GB', 'EFL League One', 'efl-league-one', 'L1')
) AS v(code, country, name, slug, short_name)
JOIN "countries" c ON c.code = v.country
-- A league already under one of these addresses is marked for Sports Intel; its public switch stays as it is.
ON CONFLICT ("slug") DO UPDATE SET "sports_intel_only" = true, "updated_at" = now();
--> statement-breakpoint
INSERT INTO "seasons" ("league_id", "provider_season", "name", "start_date", "end_date", "is_current")
SELECT l.id, '2026', '2026/27', DATE '2026-07-01', DATE '2027-06-30', true
FROM "leagues" l
WHERE l.sports_intel_only = true AND l.slug IN ('serie-b', 'laliga-2', '2-bundesliga', 'ligue-2', 'efl-league-one')
ON CONFLICT DO NOTHING;
