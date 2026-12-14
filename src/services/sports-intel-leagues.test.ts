import { describe, expect, it } from "vitest";

import { INTEL_LEAGUES, leadersOf, leadersUrl, parseLeagueRequest, parseTeamRequest, rosterUrl, seasonStats, squadOf, standingsUrl, tablesOf, topOf, momentumOf, meetingTally } from "@/services/sports-intel-leagues-parse";

const stat = (name: string, displayValue: string, value?: number) => ({ name, displayValue, value: value ?? Number(displayValue) });
const entry = (id: string, name: string, stats: object[], note?: object) => ({ team: { id, displayName: name, logos: [{ href: `https://a.espncdn.com/${id}.png` }] }, stats, ...(note ? { note } : {}) });

describe("the Leagues tab's table", () => {
  it("reads a league's single table with football's columns and its zones", () => {
    const tables = tablesOf({ name: "Premier League", children: [{ name: "2026-27 English Premier League", standings: { entries: [
      entry("382", "Manchester City", [stat("rank", "2"), stat("gamesPlayed", "15"), stat("wins", "9"), stat("ties", "3"), stat("losses", "3"), stat("pointsFor", "30"), stat("pointsAgainst", "15"), stat("pointDifferential", "+15"), stat("points", "30")]),
      entry("359", "Arsenal", [stat("rank", "1"), stat("gamesPlayed", "15"), stat("wins", "10"), stat("ties", "4"), stat("losses", "1"), stat("pointsFor", "25"), stat("pointsAgainst", "12"), stat("pointDifferential", "+13"), stat("points", "34")], { color: "#81D6AC", description: "Champions League" }),
    ] } }] }, "soccer");
    expect(tables).toHaveLength(1);
    expect(tables[0]!.name).toBeNull();
    expect(tables[0]!.columns).toEqual(["P", "W", "D", "L", "GF", "GA", "GD", "Pts"]);
    expect(tables[0]!.rows.map((r) => r.team)).toEqual(["Arsenal", "Manchester City"]);
    expect(tables[0]!.rows[0]!.cells).toEqual(["15", "10", "4", "1", "25", "12", "+13", "34"]);
    expect(tables[0]!.rows[0]!.note).toEqual({ color: "#81D6AC", text: "Champions League" });
  });

  it("keeps the NBA's conferences apart, ranked by seed, with basketball's columns", () => {
    const nba = (id: string, name: string, seed: string) => entry(id, name, [stat("playoffSeed", seed), stat("wins", "20"), stat("losses", "5"), stat("winPercent", ".800"), stat("gamesBehind", "-"), { name: "Home", displayName: "Home", type: "home", displayValue: "12-2" }, stat("streak", "W3")]);
    const tables = tablesOf({ children: [{ name: "Eastern Conference", standings: { entries: [nba("2", "Boston Celtics", "2"), nba("1", "Atlanta Hawks", "1")] } }, { name: "Western Conference", standings: { entries: [nba("24", "San Antonio Spurs", "1")] } }] }, "basketball");
    expect(tables.map((t) => t.name)).toEqual(["Eastern Conference", "Western Conference"]);
    expect(tables[0]!.rows.map((r) => r.rank)).toEqual([1, 2]);
    expect(tables[0]!.columns.slice(0, 4)).toEqual(["W", "L", "PCT", "GB"]);
    expect(tables[0]!.rows[0]!.cells[4]).toBe("12-2");
    expect(tables[0]!.rows[0]!.cells[5]).toBe("–");
  });

  it("drops a note whose colour is not a colour, and rows without a team", () => {
    const [t] = tablesOf({ standings: { entries: [entry("1", "A", [stat("rank", "1")], { color: "red;background:url(x)", description: "x" }), { stats: [] }] } }, "soccer");
    expect(t!.rows).toHaveLength(1);
    expect(t!.rows[0]!.note).toBeNull();
  });
});

describe("the Top 3 tab", () => {
  it("takes the first three of each table, conferences apart", () => {
    const row = (id: string, rank: number) => ({ rank, espnId: id, team: `T${id}`, slug: `t${id}`, logo: null, note: null, cells: [] });
    const top = topOf([{ name: "East", columns: [], rows: [row("1", 1), row("2", 2), row("3", 3), row("4", 4)] }, { name: "West", columns: [], rows: [row("5", 1), row("6", 2)] }]);
    expect(top.map((t) => [t.table, t.rank, t.slug])).toEqual([["East", 1, "t1"], ["East", 2, "t2"], ["East", 3, "t3"], ["West", 1, "t5"], ["West", 2, "t6"]]);
  });

  it("calls a side hot or cold from its latest results, newest first", () => {
    expect(momentumOf(["W", "W", "W", "L", "D"])).toEqual({ form: ["W", "W", "W", "L", "D"], temp: "hot", label: "3 wins in a row" });
    expect(momentumOf(["W", "D", "W", "W", "W"])).toMatchObject({ temp: "hot", label: "4 wins in the last 5" });
    expect(momentumOf(["L", "L", "L", "W", "W"])).toMatchObject({ temp: "cold", label: "3 defeats in a row" });
    expect(momentumOf(["L", "W", "L", "D", "L"])).toMatchObject({ temp: "cold", label: "3 defeats in the last 5" });
    expect(momentumOf(["D", "L", "D", "D", "L", "D"])).toMatchObject({ temp: "cold", label: "6 games without a win" });
    expect(momentumOf(["W", "D", "D", "W", "L"])).toMatchObject({ temp: null, label: "Unbeaten in 4" });
    expect(momentumOf(["W", "L", "D", "L", "W"])).toMatchObject({ temp: null, label: null });
    // A run longer than five counts, though only five are shown.
    expect(momentumOf(["W", "W", "W", "W", "W", "W", "W", "L"])).toMatchObject({ form: ["W", "W", "W", "W", "W"], label: "7 wins in a row" });
    expect(momentumOf([])).toEqual({ form: [], temp: null, label: null });
  });

  it("tallies past meetings from one side's view", () => {
    const m = (home: string, away: string, h: number, a: number) => ({ kickoff: "2026-01-01T00:00:00Z", league: "PL", home, away, homeScore: h, awayScore: a });
    expect(meetingTally([m("ars", "che", 2, 1), m("che", "ars", 1, 1), m("che", "ars", 3, 0)], "ars")).toEqual({ won: 1, drawn: 1, lost: 1 });
  });

  it("is asked for with { top: true }", () => {
    expect(parseLeagueRequest({ top: true })).toEqual({ slug: null, top: true });
    expect(parseLeagueRequest({ top: "yes" })).toEqual({ slug: null });
  });
});

describe("the Leagues tab's leaders", () => {
  it("reads football's goals and assists as counts, with games played", () => {
    const boards = leadersOf({ stats: [{ name: "goalsLeaders", displayName: "Goals", leaders: [{ displayValue: "Matches: 15, Goals: 13", value: 13, athlete: { displayName: "Erling Haaland", team: { displayName: "Manchester City" } } }] }] }, "soccer");
    expect(boards).toEqual([{ title: "Goals", leaders: [{ name: "Erling Haaland", team: "Manchester City", value: "13", detail: "15 games" }] }]);
  });

  it("reads the US sports' first four categories, ten each", () => {
    const leaders = Array.from({ length: 12 }, (_, i) => ({ displayValue: `${30 - i}.0`, athlete: { displayName: `P${i}` }, team: { abbreviation: "LAL" } }));
    const boards = leadersOf({ leaders: { categories: Array.from({ length: 6 }, (_, i) => ({ displayName: `Cat ${i}`, leaders })) } }, "basketball");
    expect(boards).toHaveLength(4);
    expect(boards[0]!.leaders).toHaveLength(10);
    expect(boards[0]!.leaders[0]).toEqual({ name: "P0", team: "LAL", value: "30.0", detail: null });
  });
});

describe("the Teams tab's squad", () => {
  it("groups a football squad by line, with each player's season and injury", () => {
    const player = (name: string, pos: string, extra: object = {}) => ({ displayName: name, jersey: "9", age: 25, citizenship: "England", position: { abbreviation: pos }, ...extra });
    const squad = squadOf({ athletes: [
      player("Striker", "F", { statistics: { splits: { categories: [{ stats: [{ name: "appearances", value: 14 }] }, { stats: [{ name: "totalGoals", value: 9 }, { name: "goalAssists", value: 2 }] }] } } }),
      player("Keeper", "G"), player("Back", "D", { injuries: [{ status: "Out" }] }), player("Mystery", "XX"),
    ] }, "soccer");
    expect(squad.map((g) => g.title)).toEqual(["Goalkeepers", "Defenders", "Forwards", "Others"]);
    expect(squad[2]!.players[0]!.stats).toBe("14 apps · 9 G · 2 A");
    expect(squad[1]!.players[0]!.injury).toBe("Out");
  });

  it("keeps ESPN's own groups for a grouped roster (NFL, NHL) and one list otherwise", () => {
    expect(squadOf({ athletes: [{ position: "offense", items: [{ displayName: "QB One", position: { abbreviation: "QB" } }] }] }, "football").map((g) => g.title)).toEqual(["Offense"]);
    expect(squadOf({ athletes: [{ displayName: "Guard", position: { abbreviation: "G" } }] }, "basketball")).toEqual([{ title: "Roster", players: [expect.objectContaining({ name: "Guard", pos: "G" })] }]);
    expect(squadOf({}, "soccer")).toEqual([]);
  });
});

describe("the Teams tab's season numbers", () => {
  const g = (kickoff: string, home: boolean, scored: number, conceded: number) => ({ kickoff, home, scored, conceded });
  it("splits home and away, and finds the form, the run and the extremes", () => {
    const s = seasonStats([g("2026-09-01", true, 3, 0), g("2026-09-08", false, 0, 2), g("2026-09-15", true, 1, 1), g("2026-09-22", false, 2, 1), g("2026-09-29", true, 4, 0)]);
    expect(s.all).toEqual({ played: 5, won: 3, drawn: 1, lost: 1, scored: 10, conceded: 4 });
    expect(s.home).toEqual({ played: 3, won: 2, drawn: 1, lost: 0, scored: 8, conceded: 1 });
    expect(s.away.lost).toBe(1);
    expect(s.form).toEqual(["W", "W", "D", "L", "W"]);
    expect(s.streak).toBe("2 wins in a row");
    expect(s.cleanSheets).toBe(2);
    expect(s.failedToScore).toBe(1);
    expect(s.biggestWin).toBe("4-0");
    expect(s.heaviestLoss).toBe("0-2");
  });
  it("is empty without games", () => {
    const s = seasonStats([]);
    expect(s.all.played).toBe(0);
    expect(s.streak).toBeNull();
    expect(s.biggestWin).toBeNull();
  });
});

describe("the Leagues and Teams requests", () => {
  it("takes only a league LeagueCred follows, or none for the list", () => {
    expect(parseLeagueRequest({})).toEqual({ slug: null });
    expect(parseLeagueRequest({ league: "premier-league" })).toEqual({ slug: "premier-league" });
    expect(parseLeagueRequest({ league: "nope" })).toBeNull();
    expect(parseLeagueRequest(null)).toBeNull();
  });
  it("takes a club slug and nothing else", () => {
    expect(parseTeamRequest({ team: "arsenal" })).toEqual({ slug: "arsenal" });
    expect(parseTeamRequest({ team: "../etc" })).toBeNull();
    expect(parseTeamRequest({ team: 3 })).toBeNull();
  });
  it("builds ESPN's addresses from LeagueCred's competitions", () => {
    const nba = INTEL_LEAGUES.find((l) => l.slug === "nba")!;
    const epl = INTEL_LEAGUES.find((l) => l.slug === "premier-league")!;
    expect(nba).toEqual({ slug: "nba", code: "nba", sport: "basketball" });
    expect(standingsUrl(nba)).toBe("https://site.api.espn.com/apis/v2/sports/basketball/nba/standings");
    expect(leadersUrl(epl)).toBe("https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/statistics");
    expect(leadersUrl(nba)).toBe("https://site.web.api.espn.com/apis/site/v3/sports/basketball/nba/leaders?limit=10");
    expect(rosterUrl(epl, "359")).toBe("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams/359/roster");
  });
});

describe("ESPN's wording", () => {
  it("shows baseball's number rather than its whole stat line, and splits joined group names", async () => {
    const { groupTitle } = await import("@/services/sports-intel-leagues-parse");
    const [b] = leadersOf({ leaders: { categories: [{ displayName: "Batting Average", leaders: [{ displayValue: "179-567, 42 HR, 3B, 34 2B, 106 RBI", value: 0.3157, athlete: { displayName: "Yordan Alvarez" } }] }] } }, "baseball");
    expect(b!.leaders[0]!.value).toBe(".316");
    expect(groupTitle("InjuredReserveOrOut")).toBe("Injured reserve or out");
    expect(groupTitle("offense")).toBe("Offense");
  });
});
