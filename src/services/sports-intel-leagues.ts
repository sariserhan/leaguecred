import "server-only";

import { sqlClient } from "@/db";
import { getTeamProfile, type TeamFixture } from "@/data/teams";
import { readSharedJson, type ScoresCache } from "@/services/sports-intel-scores";
import { readNews, type Article } from "@/services/sports-intel-matches";
import {
  BY_SLUG, INTEL_LEAGUES, https, leadersOf, leadersUrl, rosterUrl, seasonStats, momentumOf, squadOf, standingsUrl, tablesOf, topOf,
  type IntelLeague, type LeaderBoard, type SeasonStats, type Meeting, type Momentum, type SquadGroup, type Table, type TopClub,
} from "@/services/sports-intel-leagues-parse";

export { parseLeagueRequest, parseTeamRequest } from "@/services/sports-intel-leagues-parse";

/**
 * The Sports Intel page's Leagues and Teams tabs. Built on what LeagueCred already keeps: its
 * competitions, clubs, fixtures and team profiles, and the ESPN ids stored beside each club. Only
 * three things are read from ESPN as they are asked for, and shared for 45 seconds like the
 * Matchday reads: the grouped table (conferences and divisions included), the scoring leaders and
 * a club's squad. Admin only; nothing is stored.
 */

// ---- Reading -------------------------------------------------------------------------------

export type Fixture = { id: string; espnId: string | null; kickoff: string; status: string; home: { name: string; slug: string; logo: string | null; score: number | null }; away: { name: string; slug: string; logo: string | null; score: number | null } };
export type LeagueListing = { slug: string; code: string; sport: string; name: string; short: string; country: string | null; logo: string | null };

type Deps = { request?: typeof fetch; cache?: ScoresCache; now?: number };

/** LeagueCred's enabled competitions that the tabs cover, in its own order. */
export async function readLeagues(): Promise<LeagueListing[]> {
  const rows = await sqlClient<Array<{ slug: string; name: string; short_name: string; logo_url: string | null; country: string | null }>>`
    select l.slug, l.name, l.short_name, l.logo_url, c.name as country
    from leagues l left join countries c on c.id = l.country_id
    where l.enabled = true and l.slug = any(${INTEL_LEAGUES.map((l) => l.slug)})
    order by l.priority desc, l.name`;
  return rows.map((r) => { const l = BY_SLUG.get(r.slug)!; return { slug: r.slug, code: l.code, sport: l.sport, name: r.name, short: r.short_name, country: r.country, logo: https(r.logo_url) }; });
}

/** ESPN team id to LeagueCred's club page, for the rows of a table. */
async function clubsByEspnId(ids: string[]) {
  if (!ids.length) return new Map<string, { slug: string; name: string; logo: string | null }>();
  const rows = await sqlClient<Array<{ external_id: string; slug: string; name: string; logo_url: string | null }>>`
    select a.provider_external_id as external_id, t.slug, t.name, t.logo_url
    from team_provider_aliases a join teams t on t.id = a.team_id
    where a.provider = 'espn-web' and a.provider_external_id = any(${ids})`;
  return new Map(rows.map((r) => [r.external_id, { slug: r.slug, name: r.name, logo: https(r.logo_url) }]));
}

async function leagueTables(league: IntelLeague, deps: Deps): Promise<Table[] | null> {
  const json = await readSharedJson(standingsUrl(league), deps.request ?? fetch, deps.cache, deps.now);
  if (!json) return null;
  const tables = tablesOf(json, league.sport);
  const clubs = await clubsByEspnId(tables.flatMap((t) => t.rows.map((r) => r.espnId)));
  for (const t of tables) for (const r of t.rows) {
    const ours = clubs.get(r.espnId);
    // LeagueCred's spelling keeps the accents ESPN's table drops.
    if (ours) { r.slug = ours.slug; r.team = ours.name; r.logo = ours.logo ?? r.logo; }
  }
  return tables;
}

const FIXTURE_LIMIT = 40;

type FixtureRow = { id: string; provider: string; provider_external_id: string; kickoff_at: Date | string; status: string; hn: string; hs: string; hl: string | null; an: string; as_: string; al: string | null; home_score: number | null; away_score: number | null };
const fixturesOf = (rows: FixtureRow[]): Fixture[] => rows.map((r) => ({
  id: r.id, espnId: r.provider.startsWith("espn") && /^\d{1,12}$/.test(r.provider_external_id) ? r.provider_external_id : null,
  kickoff: new Date(r.kickoff_at).toISOString(), status: r.status,
  home: { name: r.hn, slug: r.hs, logo: https(r.hl), score: r.home_score }, away: { name: r.an, slug: r.as_, logo: https(r.al), score: r.away_score },
}));

/** The league's latest results and next games from LeagueCred's fixtures, this season. */
async function leagueFixtures(slug: string): Promise<{ recent: Fixture[]; upcoming: Fixture[] }> {
  const [recent, upcoming] = await Promise.all([
    sqlClient<FixtureRow[]>`
      select f.id, f.provider, f.provider_external_id, f.kickoff_at, f.status, h.name as hn, h.slug as hs, h.logo_url as hl, a.name as an, a.slug as as_, a.logo_url as al, f.home_score, f.away_score
      from fixtures f join leagues l on l.id = f.league_id join seasons s on s.id = f.season_id and s.is_current = true
      join teams h on h.id = f.home_team_id join teams a on a.id = f.away_team_id
      where l.slug = ${slug} and f.status = 'finished'
      order by f.kickoff_at desc limit ${FIXTURE_LIMIT}`,
    sqlClient<FixtureRow[]>`
      select f.id, f.provider, f.provider_external_id, f.kickoff_at, f.status, h.name as hn, h.slug as hs, h.logo_url as hl, a.name as an, a.slug as as_, a.logo_url as al, f.home_score, f.away_score
      from fixtures f join leagues l on l.id = f.league_id join seasons s on s.id = f.season_id and s.is_current = true
      join teams h on h.id = f.home_team_id join teams a on a.id = f.away_team_id
      where l.slug = ${slug} and f.status in ('scheduled', 'live') and f.kickoff_at >= now() - interval '3 hours'
      order by f.kickoff_at limit ${FIXTURE_LIMIT}`,
  ]);
  return { recent: fixturesOf(recent), upcoming: fixturesOf(upcoming) };
}

export type LeagueView = { checkedAt: string; league: LeagueListing; tables: Table[] | null; fixtures: { recent: Fixture[]; upcoming: Fixture[] }; leaders: LeaderBoard[] | null; news: Article[]; clubs: Array<{ slug: string; name: string; logo: string | null }> };

/** One league: ESPN's table, LeagueCred's fixtures, the leaders and the league's news. */
export async function readLeague(slug: string, deps: Deps = {}): Promise<LeagueView | null> {
  const league = BY_SLUG.get(slug);
  const listing = (await readLeagues()).find((l) => l.slug === slug);
  if (!league || !listing) return null;
  const [tables, fixtures, leadersJson, news, clubs] = await Promise.all([
    leagueTables(league, deps),
    leagueFixtures(slug),
    readSharedJson(leadersUrl(league), deps.request ?? fetch, deps.cache, deps.now),
    readNews([{ sport: league.sport, league: league.code }], deps.request ?? fetch, deps.cache, deps.now).then((n) => n.articles).catch(() => [] as Article[]),
    readLeagueClubs(slug),
  ]);
  return { checkedAt: new Date(deps.now ?? Date.now()).toISOString(), league: listing, tables, fixtures, leaders: leadersJson ? leadersOf(leadersJson, league.sport) : null, news: news.slice(0, 8), clubs };
}

export type Rank = { rank: number; table: string | null; of: number };
export type LastGame = { kickoff: string; league: string; home: boolean; opponent: string; opponentSlug: string; opponentLogo: string | null; scored: number; conceded: number; result: "W" | "D" | "L" };
export type SideDetail = Momentum & {
  rank: Rank | null;
  last: LastGame[];
  /** At this venue (home for the home side, away for the away side) in this league this season. */
  venue: { played: number; won: number; drawn: number; lost: number; scored: number; conceded: number } | null;
  /** Goals a game over the last five. */
  avg: { scored: number; conceded: number } | null;
};
export type TopGame = Fixture & { leagueSlug: string; detail: { home: SideDetail; away: SideDetail; meetings: Meeting[] } };
export type TopWeek = { league: LeagueListing; top: TopClub[]; games: TopGame[] };
export type TopWeekView = { checkedAt: string; days: number; leagues: TopWeek[]; noTable: string[] };
const TOP_DAYS = 7;
const RECENT = 10;
const MEETINGS = 5;

/**
 * Each league's top three (each conference's or group's, where the league has them) from ESPN's
 * table, and their games in that league over the next seven days, from LeagueCred's fixtures. Each
 * game carries how both sides come into it: their places in the table, their last five results in
 * any competition, hot or cold, their record at that venue this season, goals a game, and the two
 * sides' last five meetings. A competition ESPN keeps no table for (a cup) is named in noTable.
 */
export async function readTopWeek(deps: Deps = {}): Promise<TopWeekView> {
  const listings = await readLeagues();
  const read = await Promise.all(listings.map(async (league) => {
    const tables = await leagueTables(BY_SLUG.get(league.slug)!, deps).catch(() => null);
    const top = tables ? topOf(tables) : [];
    if (!top.length) return { league, top, games: [] as Fixture[], ranks: new Map<string, Rank>() };
    const ranks = new Map<string, Rank>();
    for (const t of tables ?? []) for (const r of t.rows) if (r.slug && !ranks.has(r.slug)) ranks.set(r.slug, { rank: r.rank, table: t.name, of: t.rows.length });
    const slugs = top.map((t) => t.slug).filter((s): s is string => !!s);
    const games = slugs.length ? fixturesOf(await sqlClient<FixtureRow[]>`
      select f.id, f.provider, f.provider_external_id, f.kickoff_at, f.status, h.name as hn, h.slug as hs, h.logo_url as hl, a.name as an, a.slug as as_, a.logo_url as al, f.home_score, f.away_score
      from fixtures f join leagues l on l.id = f.league_id
      join teams h on h.id = f.home_team_id join teams a on a.id = f.away_team_id
      where l.slug = ${league.slug} and f.status in ('scheduled', 'live')
        and f.kickoff_at >= now() - interval '3 hours' and f.kickoff_at < now() + make_interval(days => ${TOP_DAYS})
        and (h.slug = any(${slugs}) or a.slug = any(${slugs}))
      order by f.kickoff_at limit ${FIXTURE_LIMIT}`) : [];
    return { league, top, games, ranks };
  }));

  const all = read.flatMap((r) => r.games.map((g) => ({ g, league: r.league.slug })));
  const sides = [...new Set(all.flatMap(({ g }) => [g.home.slug, g.away.slug]))];
  const [recent, venues, met] = all.length ? await Promise.all([lastGames(sides), venueRecords(sides), meetingsOf(all.map(({ g }) => [g.home.slug, g.away.slug] as [string, string]))]) : [new Map(), new Map(), new Map()];

  const side = (slug: string, home: boolean, league: string, ranks: Map<string, Rank>): SideDetail => {
    const last = (recent.get(slug) ?? []) as LastGame[];
    const five = last.slice(0, 5);
    return {
      ...momentumOf(last.map((x) => x.result)),
      rank: ranks.get(slug) ?? null,
      last: five,
      venue: venues.get(`${slug}|${league}|${home}`) ?? null,
      avg: five.length ? { scored: round1(five.reduce((n, x) => n + x.scored, 0) / five.length), conceded: round1(five.reduce((n, x) => n + x.conceded, 0) / five.length) } : null,
    };
  };
  const leagues = read.filter((r) => r.top.length).map((r): TopWeek => ({
    league: r.league, top: r.top,
    games: r.games.map((g) => ({ ...g, leagueSlug: r.league.slug, detail: {
      home: side(g.home.slug, true, r.league.slug, r.ranks), away: side(g.away.slug, false, r.league.slug, r.ranks),
      meetings: met.get(pairKey(g.home.slug, g.away.slug)) ?? [],
    } })),
  }));
  return {
    checkedAt: new Date(deps.now ?? Date.now()).toISOString(), days: TOP_DAYS, leagues,
    noTable: read.filter((r) => !r.top.length).map((r) => r.league.name),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pairKey = (a: string, b: string) => [a, b].sort().join("|");
const resultOf = (scored: number, conceded: number) => (scored > conceded ? "W" : scored < conceded ? "L" : "D") as LastGame["result"];

/** Each club's latest finished games in any competition, newest first. */
async function lastGames(slugs: string[]): Promise<Map<string, LastGame[]>> {
  const rows = await sqlClient<Array<{ slug: string; kickoff_at: Date | string; league: string; home: boolean; scored: number; conceded: number; opp: string; opp_slug: string; opp_logo: string | null }>>`
    with t as (select id, slug from teams where slug = any(${slugs})),
    g as (
      select t.slug, f.kickoff_at, l.short_name as league, true as home, f.home_score as scored, f.away_score as conceded, f.away_team_id as opp_id
      from t join fixtures f on f.home_team_id = t.id join leagues l on l.id = f.league_id
      where f.status = 'finished' and f.home_score is not null and f.away_score is not null
      union all
      select t.slug, f.kickoff_at, l.short_name, false, f.away_score, f.home_score, f.home_team_id
      from t join fixtures f on f.away_team_id = t.id join leagues l on l.id = f.league_id
      where f.status = 'finished' and f.home_score is not null and f.away_score is not null
    ),
    n as (select g.*, row_number() over (partition by g.slug order by g.kickoff_at desc) as n from g)
    select n.slug, n.kickoff_at, n.league, n.home, n.scored, n.conceded, o.name as opp, o.slug as opp_slug, o.logo_url as opp_logo
    from n join teams o on o.id = n.opp_id where n.n <= ${RECENT} order by n.slug, n.kickoff_at desc`;
  const out = new Map<string, LastGame[]>();
  for (const r of rows) {
    const list = out.get(r.slug) ?? [];
    list.push({ kickoff: new Date(r.kickoff_at).toISOString(), league: r.league, home: r.home, opponent: r.opp, opponentSlug: r.opp_slug, opponentLogo: https(r.opp_logo), scored: r.scored, conceded: r.conceded, result: resultOf(r.scored, r.conceded) });
    out.set(r.slug, list);
  }
  return out;
}

/** Each club's record at home and away in each league this season, keyed slug|league|home. */
async function venueRecords(slugs: string[]): Promise<Map<string, NonNullable<SideDetail["venue"]>>> {
  const rows = await sqlClient<Array<{ slug: string; league: string; home: boolean; played: number; won: number; drawn: number; lost: number; scored: number; conceded: number }>>`
    with t as (select id, slug from teams where slug = any(${slugs})),
    g as (
      select t.slug, f.league_id, (f.home_team_id = t.id) as home,
        case when f.home_team_id = t.id then f.home_score else f.away_score end as scored,
        case when f.home_team_id = t.id then f.away_score else f.home_score end as conceded
      from t join fixtures f on (f.home_team_id = t.id or f.away_team_id = t.id)
      join seasons s on s.id = f.season_id and s.is_current = true
      where f.status = 'finished' and f.home_score is not null and f.away_score is not null
    )
    select g.slug, l.slug as league, g.home, count(*)::int as played,
      count(*) filter (where scored > conceded)::int as won, count(*) filter (where scored = conceded)::int as drawn,
      count(*) filter (where scored < conceded)::int as lost, sum(scored)::int as scored, sum(conceded)::int as conceded
    from g join leagues l on l.id = g.league_id group by g.slug, l.slug, g.home`;
  return new Map(rows.map((r) => [`${r.slug}|${r.league}|${r.home}`, { played: r.played, won: r.won, drawn: r.drawn, lost: r.lost, scored: r.scored, conceded: r.conceded }]));
}

/** The last five finished meetings of each pair, either way round, newest first, keyed by pairKey. */
async function meetingsOf(pairs: Array<[string, string]>): Promise<Map<string, Meeting[]>> {
  // Each pair once, in one order: A v B and B v A this week share their meetings.
  const sorted = pairs.map((p) => [...p].sort() as [string, string]);
  const xs = sorted.map((p) => p[0]), ys = sorted.map((p) => p[1]);
  const rows = await sqlClient<Array<{ x: string; y: string; kickoff_at: Date | string; league: string; hs: string; as_: string; home_score: number; away_score: number }>>`
    with p as (select distinct x, y from unnest(${xs}::text[], ${ys}::text[]) as p(x, y)),
    m as (
      select p.x, p.y, f.kickoff_at, l.short_name as league, h.slug as hs, a.slug as as_, f.home_score, f.away_score,
        row_number() over (partition by p.x, p.y order by f.kickoff_at desc) as n
      from p join teams h on h.slug in (p.x, p.y) join teams a on a.slug in (p.x, p.y) and a.id <> h.id
      join fixtures f on f.home_team_id = h.id and f.away_team_id = a.id join leagues l on l.id = f.league_id
      where f.status = 'finished' and f.home_score is not null and f.away_score is not null
    )
    select * from m where n <= ${MEETINGS} order by x, y, kickoff_at desc`;
  const out = new Map<string, Meeting[]>();
  for (const r of rows) {
    const k = pairKey(r.x, r.y), list = out.get(k) ?? [];
    list.push({ kickoff: new Date(r.kickoff_at).toISOString(), league: r.league, home: r.hs, away: r.as_, homeScore: r.home_score, awayScore: r.away_score });
    out.set(k, list);
  }
  return out;
}

export type TeamView = {
  checkedAt: string;
  team: { slug: string; name: string; short: string; logo: string | null; country: string | null; espnId: string | null };
  leagues: Array<{ slug: string; name: string; covered: boolean }>;
  league: LeagueListing | null;
  position: { rank: number; table: string | null; of: number; cells: string[]; columns: string[] } | null;
  stats: SeasonStats;
  upcoming: TeamFixture[];
  recent: TeamFixture[];
  squad: SquadGroup[] | null;
};

/** One club: LeagueCred's profile and fixtures, its place in ESPN's table and its squad. */
export async function readTeam(slug: string, deps: Deps = {}): Promise<TeamView | null> {
  const profile = await getTeamProfile(slug);
  if (!profile) return null;
  const [alias] = await sqlClient<Array<{ external_id: string }>>`
    select provider_external_id as external_id from team_provider_aliases where provider = 'espn-web' and team_id = ${profile.team.id} limit 1`;
  const espnId = alias?.external_id && /^\d{1,12}$/.test(alias.external_id) ? alias.external_id : null;
  const listings = await readLeagues();
  // The club's domestic league first: a cup is where it plays, not where it ranks.
  const own = profile.leagues.map((l) => listings.find((x) => x.slug === l.slug)).filter((l): l is LeagueListing => !!l)
    .sort((a, b) => Number(/champions|europa|conference|libertadores/.test(a.slug)) - Number(/champions|europa|conference|libertadores/.test(b.slug)));
  const league = own[0] ?? null;
  const intel = league ? BY_SLUG.get(league.slug)! : null;

  const played = await sqlClient<Array<{ home: boolean; scored: number; conceded: number; kickoff_at: Date | string }>>`
    select (f.home_team_id = ${profile.team.id}) as home,
      case when f.home_team_id = ${profile.team.id} then f.home_score else f.away_score end as scored,
      case when f.home_team_id = ${profile.team.id} then f.away_score else f.home_score end as conceded, f.kickoff_at
    from fixtures f join seasons s on s.id = f.season_id and s.is_current = true
    where (f.home_team_id = ${profile.team.id} or f.away_team_id = ${profile.team.id}) and f.status = 'finished'
      and f.home_score is not null and f.away_score is not null ${league ? sqlClient`and f.league_id = (select id from leagues where slug = ${league.slug})` : sqlClient``}`;

  const [tables, rosterJson] = await Promise.all([
    intel ? leagueTables(intel, deps) : Promise.resolve(null),
    intel && espnId ? readSharedJson(rosterUrl(intel, espnId), deps.request ?? fetch, deps.cache, deps.now) : Promise.resolve(null),
  ]);
  let position: TeamView["position"] = null;
  for (const t of tables ?? []) {
    const row = t.rows.find((r) => r.slug === profile.team.slug || (espnId !== null && r.espnId === espnId));
    if (row) { position = { rank: row.rank, table: t.name, of: t.rows.length, cells: row.cells, columns: t.columns }; break; }
  }
  return {
    checkedAt: new Date(deps.now ?? Date.now()).toISOString(),
    team: { slug: profile.team.slug, name: profile.team.name, short: profile.team.shortName, logo: https(profile.team.logoUrl), country: profile.team.country, espnId },
    leagues: profile.leagues.map((l) => ({ slug: l.slug, name: l.name, covered: BY_SLUG.has(l.slug) })),
    league, position,
    stats: seasonStats(played.map((p) => ({ home: p.home, scored: p.scored, conceded: p.conceded, kickoff: new Date(p.kickoff_at).toISOString() }))),
    upcoming: profile.upcoming, recent: profile.recent,
    squad: rosterJson && intel ? squadOf(rosterJson, intel.sport) : null,
  };
}

/** Clubs in a league for the Teams tab's picker, from LeagueCred's catalogue for the current season. */
export async function readLeagueClubs(slug: string): Promise<Array<{ slug: string; name: string; logo: string | null }>> {
  const rows = await sqlClient<Array<{ slug: string; name: string; logo_url: string | null }>>`
    select distinct t.slug, t.name, t.logo_url
    from league_team_memberships m
    join leagues l on l.id = m.league_id and l.slug = ${slug}
    join seasons s on s.id = m.season_id and s.is_current = true
    join teams t on t.id = m.team_id
    order by t.name`;
  return rows.map((r) => ({ slug: r.slug, name: r.name, logo: https(r.logo_url) }));
}
