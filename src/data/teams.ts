import "server-only";

import { cache } from "react";

import { cacheLife, cacheTag } from "next/cache";

import { LEAGUE_NAV_TAG } from "@/lib/site-settings";
import { sqlClient } from "@/db";
import type { FixtureStatus } from "@/db/schema";

export type TeamProfileData = {
  team: { id: string; name: string; slug: string; shortName: string; logoUrl: string | null; country: string | null };
  leagues: Array<{ slug: string; name: string }>;
  record: { played: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number };
  upcoming: TeamFixture[];
  recent: TeamFixture[];
};

export type TeamFixture = {
  id: string;
  leagueName: string;
  leagueSlug: string;
  opponent: string;
  opponentLogoUrl: string | null;
  home: boolean;
  kickoff: string;
  status: FixtureStatus;
  teamScore: number | null;
  opponentScore: number | null;
};

export type TeamNavTeam = { slug: string; name: string; logoUrl: string | null };
export type LeagueNavOption = { slug: string; name: string; country: string | null; logoUrl: string | null };

type FixtureRow = {
  id: string;
  league_name: string;
  league_slug: string;
  opponent: string;
  opponent_logo_url: string | null;
  home: boolean;
  kickoff_at: Date;
  status: FixtureStatus;
  team_score: number | null;
  opponent_score: number | null;
};

/**
 * The canonical slug for a team id.
 *
 * Team pages used to live at /teams/<name>-<uuid>. Those links are still in the
 * wild, and the id inside one is enough to say which page it meant, so the old
 * URL can be redirected instead of answering 404.
 */
export const getTeamSlugById = cache(async function getTeamSlugById(teamId: string): Promise<string | null> {
  const [team] = await sqlClient<Array<{ slug: string }>>`
    select slug from teams where id = ${teamId} limit 1`;
  return team?.slug ?? null;
});

/**
 * The club that used to answer to a slug, for a page that has since moved.
 *
 * Consulted only after a lookup by the current slug has failed, so a club
 * living at an address always wins over one that used to.
 */
export const getTeamSlugByFormerSlug = cache(async function getTeamSlugByFormerSlug(slug: string): Promise<string | null> {
  const [row] = await sqlClient<Array<{ slug: string }>>`
    select t.slug
    from team_slug_history h
    join teams t on t.id = h.team_id
    where h.slug = ${slug}
    limit 1`;
  return row?.slug ?? null;
});

/**
 * One club's page data. Only public leagues count, unless `sportsIntel` asks for the leagues kept for
 * the Sports Intel tabs too (leagues.sports_intel_only), which must never reach the public page.
 */
export const getTeamProfile = cache(async function getTeamProfile(teamSlug: string, sportsIntel = false): Promise<TeamProfileData | null> {
  return sportsIntel ? readTeamProfile(teamSlug, true) : publicTeamProfile(teamSlug);
});

async function publicTeamProfile(teamSlug: string) {
  "use cache: remote";
  cacheTag(LEAGUE_NAV_TAG);
  cacheLife({ revalidate: 900, expire: 1800 });
  return readTeamProfile(teamSlug, false);
}

async function readTeamProfile(teamSlug: string, sportsIntel: boolean): Promise<TeamProfileData | null> {
  const [team] = await sqlClient<Array<{ id: string; name: string; slug: string; short_name: string; logo_url: string | null; country: string | null }>>`
    select t.id, t.name, t.slug, t.short_name, t.logo_url, c.name as country
    from teams t left join countries c on c.id = t.country_id
    where t.slug = ${teamSlug}
    limit 1`;
  if (!team) return null;

  const [leagueRows, recordRows, upcomingRows, recentRows] = await Promise.all([
    sqlClient<Array<{ slug: string; name: string }>>`
      select distinct l.slug, l.name
      from league_team_memberships membership
      join leagues l on l.id = membership.league_id and (l.enabled = true or (${sportsIntel} and l.sports_intel_only = true))
      join seasons s on s.id = membership.season_id and s.is_current = true
      where membership.team_id = ${team.id}
      order by l.name`,
    sqlClient<Array<{ played: number; wins: number; draws: number; losses: number; goals_for: number; goals_against: number }>>`
      select count(*) filter (where f.status = 'finished')::int as played,
        count(*) filter (where f.status = 'finished' and f.winner_team_id = ${team.id})::int as wins,
        count(*) filter (where f.status = 'finished' and f.winner_team_id is null)::int as draws,
        count(*) filter (where f.status = 'finished' and f.winner_team_id is not null and f.winner_team_id <> ${team.id})::int as losses,
        coalesce(sum(case when f.home_team_id = ${team.id} then f.home_score else f.away_score end) filter (where f.status = 'finished'), 0)::int as goals_for,
        coalesce(sum(case when f.home_team_id = ${team.id} then f.away_score else f.home_score end) filter (where f.status = 'finished'), 0)::int as goals_against
      from fixtures f
      join seasons s on s.id = f.season_id and s.is_current = true
      join leagues l on l.id = f.league_id and (l.enabled = true or (${sportsIntel} and l.sports_intel_only = true))
      where f.home_team_id = ${team.id} or f.away_team_id = ${team.id}`,
    sqlClient<FixtureRow[]>`
      select f.id, l.name as league_name, l.slug as league_slug,
        case when f.home_team_id = ${team.id} then a.name else h.name end as opponent,
        case when f.home_team_id = ${team.id} then a.logo_url else h.logo_url end as opponent_logo_url,
        (f.home_team_id = ${team.id}) as home, f.kickoff_at, f.status,
        case when f.home_team_id = ${team.id} then f.home_score else f.away_score end as team_score,
        case when f.home_team_id = ${team.id} then f.away_score else f.home_score end as opponent_score
      from fixtures f
      join leagues l on l.id = f.league_id and (l.enabled = true or (${sportsIntel} and l.sports_intel_only = true))
      join teams h on h.id = f.home_team_id
      join teams a on a.id = f.away_team_id
      where (f.home_team_id = ${team.id} or f.away_team_id = ${team.id})
        and f.status = 'scheduled' and f.kickoff_at >= now()
      order by f.kickoff_at
      limit 12`,
    sqlClient<FixtureRow[]>`
      select f.id, l.name as league_name, l.slug as league_slug,
        case when f.home_team_id = ${team.id} then a.name else h.name end as opponent,
        case when f.home_team_id = ${team.id} then a.logo_url else h.logo_url end as opponent_logo_url,
        (f.home_team_id = ${team.id}) as home, f.kickoff_at, f.status,
        case when f.home_team_id = ${team.id} then f.home_score else f.away_score end as team_score,
        case when f.home_team_id = ${team.id} then f.away_score else f.home_score end as opponent_score
      from fixtures f
      join leagues l on l.id = f.league_id and (l.enabled = true or (${sportsIntel} and l.sports_intel_only = true))
      join teams h on h.id = f.home_team_id
      join teams a on a.id = f.away_team_id
      where (f.home_team_id = ${team.id} or f.away_team_id = ${team.id})
        and f.kickoff_at < now() and f.status in ('finished', 'cancelled', 'abandoned', 'postponed')
      order by f.kickoff_at desc
      limit 12`,
  ]);

  const record = recordRows[0] ?? { played: 0, wins: 0, draws: 0, losses: 0, goals_for: 0, goals_against: 0 };
  const mapFixture = (fixture: FixtureRow): TeamFixture => ({
    id: fixture.id,
    leagueName: fixture.league_name,
    leagueSlug: fixture.league_slug,
    opponent: fixture.opponent,
    opponentLogoUrl: fixture.opponent_logo_url,
    home: fixture.home,
    kickoff: new Date(fixture.kickoff_at).toISOString(),
    status: fixture.status,
    teamScore: fixture.team_score,
    opponentScore: fixture.opponent_score,
  });
  return {
    team: { id: team.id, name: team.name, slug: team.slug, shortName: team.short_name, logoUrl: team.logo_url, country: team.country },
    leagues: leagueRows,
    record: { played: record.played, wins: record.wins, draws: record.draws, losses: record.losses, goalsFor: record.goals_for, goalsAgainst: record.goals_against },
    upcoming: upcomingRows.map(mapFixture),
    recent: recentRows.map(mapFixture),
  };
}

/**
 * The header menu is built in the root layout, so this runs on every route.
 * It deliberately returns leagues only — there are hundreds of teams, and
 * inlining them all into every page is what {@link getLeagueNavTeams} avoids.
 */
export const getLeagueNavOptions = cache(async function getLeagueNavOptions(): Promise<LeagueNavOption[]> {
  "use cache: remote";
  cacheTag(LEAGUE_NAV_TAG);
  // The catalogue moves when a league is enabled or a season rolls over, both
  // of which are rare and neither of which is urgent. The admin action that
  // enables a league updates the tag; this is the backstop for a change made
  // by a job or by hand.
  cacheLife("hours");

  return sqlClient<LeagueNavOption[]>`
    select l.slug, l.name, c.name as country, l.logo_url as "logoUrl"
    from leagues l
    join countries c on c.id = l.country_id
    where l.enabled = true
      and exists (
        select 1 from league_team_memberships membership
        join seasons s on s.id = membership.season_id and s.is_current = true
        where membership.league_id = l.id)
    order by l.priority, l.name`;
});

/** The clubs in one league's current season, fetched when the menu opens it. */
export const getLeagueNavTeams = cache(async function getLeagueNavTeams(
  leagueSlug: string,
): Promise<TeamNavTeam[]> {
  return sqlClient<TeamNavTeam[]>`
    select distinct t.slug, t.name, t.logo_url as "logoUrl"
    from teams t
    join league_team_memberships membership on membership.team_id = t.id
    join seasons s on s.id = membership.season_id and s.is_current = true
    join leagues l on l.id = membership.league_id
    where l.slug = ${leagueSlug} and l.enabled = true
    order by t.name`;
});
