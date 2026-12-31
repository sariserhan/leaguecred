import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { sqlClient } from "@/db";
import { getTeamProfile } from "@/data/teams";
import { readLeague, readLeagues, readTeam, readTopWeek } from "@/services/sports-intel-leagues";

// Public team pages are cached, and Next's cache calls throw outside Next: the reads under them are what is tested.
vi.mock("next/cache", async (original) => ({ ...(await original<typeof import("next/cache")>()), cacheTag: () => {}, cacheLife: () => {} }));

// The seed's Süper Lig, its season and matchweek, and two of its clubs.
const superLig = "10000000-0000-4000-8000-000000000001";
const season = "20000000-0000-4000-8000-000000000001";
const matchweek = "30000000-0000-4000-8000-000000000001";
const galatasaray = "40000000-0000-4000-8000-000000000001";
const fenerbahce = "40000000-0000-4000-8000-000000000003";

const tag = crypto.randomUUID().slice(0, 8);
const espnId = String(900000000 + Math.floor(Math.random() * 99999));
const fixtureId = crypto.randomUUID();
const soonId = crypto.randomUUID();
const laterId = crypto.randomUUID();
// An ESPN id held by a club of another sport (ESPN numbers each sport's teams on its own).
const otherTeam = crypto.randomUUID();
const otherEspnId = String(800000000 + Math.floor(Math.random() * 99999));

/** ESPN as the routes would read it: a table naming Galatasaray by its ESPN id, a squad and its news; no leaders or league news. */
const espn: typeof fetch = async (input) => {
  const url = String(input);
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  if (url.endsWith("/soccer/tur.1/standings")) return json({ children: [{ name: "2026-27 Turkish Super Lig", standings: { entries: [
    { team: { id: espnId, displayName: "Galatasaray (ESPN spelling)" }, stats: [{ name: "rank", value: 1, displayValue: "1" }, { name: "points", value: 30, displayValue: "30" }] },
    { team: { id: "1", displayName: "Unknown FC" }, stats: [{ name: "rank", value: 2, displayValue: "2" }] },
    { team: { id: otherEspnId, displayName: "Fenerbahçe" }, stats: [{ name: "rank", value: 3, displayValue: "3" }] },
  ] } }] });
  if (url.includes(`/soccer/tur.1/news?team=${espnId}&`)) return json({ articles: [{ id: "9", headline: "Galatasaray win the derby", published: "2026-12-13T20:00:00Z", links: { web: { href: "https://www.espn.com/soccer/story/9" } } }] });
  if (url.endsWith(`/teams/${espnId}/roster`)) return json({ athletes: [{ displayName: "Mauro Icardi", jersey: "9", position: { abbreviation: "F" }, injuries: [{ status: "Out" }] }] });
  return new Response("{}", { status: 404 });
};

beforeAll(async () => {
  await sqlClient`insert into league_team_memberships (league_id, season_id, team_id, source_provider, source_scope)
    values (${superLig}, ${season}, ${galatasaray}, 'test', ${`intel-${tag}`}), (${superLig}, ${season}, ${fenerbahce}, 'test', ${`intel-${tag}`})
    on conflict (league_id, season_id, team_id) do nothing`;
  await sqlClient`insert into team_provider_aliases (provider, provider_external_id, team_id, source_name) values ('espn-web', ${espnId}, ${galatasaray}, 'Galatasaray')`;
  await sqlClient`insert into teams (id, provider, provider_external_id, name, slug, short_name) values (${otherTeam}, 'test', ${`intel-${tag}-other`}, ${`Other Sport ${tag}`}, ${`other-sport-${tag}`}, 'OTH')`;
  await sqlClient`insert into team_provider_aliases (provider, provider_external_id, team_id, source_name) values ('espn-web', ${otherEspnId}, ${otherTeam}, 'Other Sport')`;
  await sqlClient`insert into fixtures (id, provider, provider_external_id, league_id, season_id, matchweek_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, winner_team_id, last_synced_at)
    values (${fixtureId}, 'test', ${`intel-${tag}`}, ${superLig}, ${season}, ${matchweek}, ${galatasaray}, ${fenerbahce}, now() - interval '3 days', 'finished', 3, 1, ${galatasaray}, now())`;
  // Galatasaray at home in two days, and again in nine: only the first is this week.
  await sqlClient`insert into fixtures (id, provider, provider_external_id, league_id, season_id, matchweek_id, home_team_id, away_team_id, kickoff_at, status, last_synced_at)
    values (${soonId}, 'test', ${`intel-${tag}-soon`}, ${superLig}, ${season}, ${matchweek}, ${galatasaray}, ${fenerbahce}, now() + interval '2 days', 'scheduled', now()),
      (${laterId}, 'test', ${`intel-${tag}-later`}, ${superLig}, ${season}, ${matchweek}, ${fenerbahce}, ${galatasaray}, now() + interval '9 days', 'scheduled', now())`;
});

afterAll(async () => {
  await sqlClient`delete from fixtures where id = any(${[fixtureId, soonId, laterId]})`;
  await sqlClient`delete from team_provider_aliases where provider = 'espn-web' and provider_external_id = any(${[espnId, otherEspnId]})`;
  await sqlClient`delete from teams where id = ${otherTeam}`;
  await sqlClient`delete from league_team_memberships where source_scope = ${`intel-${tag}`}`;
});

describe("the Sports Intel Leagues tab", () => {
  it("lists only the competitions LeagueCred follows on ESPN, with ESPN's code and sport", async () => {
    const leagues = await readLeagues();
    expect(leagues.find((l) => l.slug === "super-lig")).toMatchObject({ code: "tur.1", sport: "soccer", name: "Süper Lig" });
    expect(leagues.some((l) => l.slug === "j1-league")).toBe(false);
  });

  it("reads a league's table onto LeagueCred's clubs, with its fixtures and clubs", async () => {
    const view = await readLeague("super-lig", { request: espn, cache: new Map() });
    expect(view).not.toBeNull();
    const [table] = view!.tables!;
    expect(table!.rows[0]).toMatchObject({ team: "Galatasaray", slug: "galatasaray", rank: 1 });
    expect(table!.rows[1]).toMatchObject({ team: "Unknown FC", slug: null });
    // The id names a club outside this league, so the row is matched by name within the league.
    expect(table!.rows[2]).toMatchObject({ slug: "fenerbahce", rank: 3 });
    expect(view!.fixtures.recent.some((f) => f.id === fixtureId && f.home.score === 3 && f.away.slug === "fenerbahce")).toBe(true);
    expect(view!.fixtures.upcoming.length).toBeGreaterThan(0);
    expect(view!.clubs.map((c) => c.slug)).toEqual(expect.arrayContaining(["galatasaray", "fenerbahce"]));
    expect(view!.leaders).toBeNull();
    expect(view!.news).toEqual([]);
  });

  it("says nothing for a league that is not followed", async () => {
    expect(await readLeague("j1-league", { request: espn, cache: new Map() })).toBeNull();
  });
});

describe("the Sports Intel Teams tab", () => {
  it("reads a club's place in the table, season numbers and squad", async () => {
    const view = await readTeam("galatasaray", { request: espn, cache: new Map() });
    expect(view).not.toBeNull();
    expect(view!.team).toMatchObject({ slug: "galatasaray", espnId });
    expect(view!.league?.slug).toBe("super-lig");
    expect(view!.position).toMatchObject({ rank: 1, of: 3 });
    expect(view!.stats.all).toMatchObject({ won: 1, scored: 3, conceded: 1 });
    expect(view!.stats.home.played).toBe(1);
    expect(view!.squad?.[0]?.players[0]).toMatchObject({ name: "Mauro Icardi", injury: "Out" });
    expect(view!.upcoming.length).toBeGreaterThan(0);
    expect(view!.news).toEqual([expect.objectContaining({ headline: "Galatasaray win the derby", link: "https://www.espn.com/soccer/story/9" })]);
  });

  it("has no squad for a club without an ESPN id, and nothing for an unknown slug", async () => {
    const view = await readTeam("fenerbahce", { request: espn, cache: new Map() });
    expect(view!.team.espnId).toBeNull();
    expect(view!.squad).toBeNull();
    expect(view!.news).toEqual([]);
    expect(await readTeam(`no-such-club-${tag}`, { request: espn, cache: new Map() })).toBeNull();
  });
});

describe("the Sports Intel Top 3 tab", () => {
  it("reads each league's top three and their games this week, and names leagues with no table", async () => {
    const view = await readTopWeek({ request: espn, cache: new Map() });
    expect(view.days).toBe(7);
    const lig = view.leagues.find((l) => l.league.slug === "super-lig");
    expect(lig!.top.map((t) => t.slug)).toEqual(["galatasaray", null, "fenerbahce"]);
    const ids = lig!.games.map((g) => g.id);
    expect(ids).toContain(soonId);
    expect(ids).not.toContain(laterId);
    expect(ids).not.toContain(fixtureId);
    const tops = ["galatasaray", "fenerbahce"];
    expect(lig!.games.every((g) => tops.includes(g.home.slug) || tops.includes(g.away.slug))).toBe(true);
    // Galatasaray beat Fenerbahçe 3-1 three days ago, at home: the latest result of each.
    const soon = lig!.games.find((g) => g.id === soonId)!;
    expect(soon.leagueSlug).toBe("super-lig");
    expect(soon.detail.home.rank).toEqual({ rank: 1, table: null, of: 3 });
    expect(soon.detail.away.rank).toEqual({ rank: 3, table: null, of: 3 });
    expect(soon.detail.home.form[0]).toBe("W");
    expect(soon.detail.away.form[0]).toBe("L");
    expect(soon.detail.home.venue).toMatchObject({ won: 1, scored: 3, conceded: 1 });
    // The stub serves no other table, so every other followed league is listed as without one.
    expect(view.noTable.length).toBe((await readLeagues()).length - 1);
  });
});

describe("leagues kept only for Sports Intel", () => {
  const serieBGame = crypto.randomUUID();
  afterAll(async () => { await sqlClient`delete from fixtures where id = ${serieBGame}`; });

  it("lists the second divisions for Sports Intel while they stay off the public site", async () => {
    const leagues = await readLeagues();
    expect(leagues.find((l) => l.slug === "serie-b")).toMatchObject({ code: "ita.2", sport: "soccer" });
    const [row] = await sqlClient<Array<{ enabled: boolean; sports_intel_only: boolean }>>`select enabled, sports_intel_only from leagues where slug = 'serie-b'`;
    expect(row).toEqual({ enabled: false, sports_intel_only: true });
  });

  it("shows a club's Sports Intel league games to the Teams tab, never on its public page", async () => {
    const [serieB] = await sqlClient<Array<{ league: string; season: string }>>`
      select l.id as league, s.id as season from leagues l join seasons s on s.league_id = l.id and s.is_current where l.slug = 'serie-b'`;
    const [week] = await sqlClient<Array<{ id: string }>>`
      insert into matchweeks (league_id, season_id, provider_round_name, display_name, slug, start_at, lock_at, end_at)
      values (${serieB!.league}, ${serieB!.season}, ${`intel-${tag}-b`}, 'Test week', ${`intel-${tag}-b`}, now(), now() + interval '1 day', now() + interval '7 days')
      returning id`;
    await sqlClient`insert into fixtures (id, provider, provider_external_id, league_id, season_id, matchweek_id, home_team_id, away_team_id, kickoff_at, status, last_synced_at)
      values (${serieBGame}, 'test', ${`intel-${tag}-b`}, ${serieB!.league}, ${serieB!.season}, ${week!.id}, ${galatasaray}, ${fenerbahce}, now() + interval '1 day', 'scheduled', now())`;
    const publicPage = await getTeamProfile("galatasaray");
    expect(publicPage!.upcoming.some((f) => f.id === serieBGame)).toBe(false);
    const intel = await getTeamProfile("galatasaray", true);
    expect(intel!.upcoming.some((f) => f.id === serieBGame)).toBe(true);
    await sqlClient`delete from fixtures where id = ${serieBGame}`;
    await sqlClient`delete from matchweeks where id = ${week!.id}`;
  });
});
