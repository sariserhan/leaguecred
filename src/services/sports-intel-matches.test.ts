import { describe, expect, it } from "vitest";

import { MAX_LEAGUES, MAX_NEWS_LEAGUES, articlesOf, dayUrl, newsUrl, parseNewsRequest, readNews, readTeamNews, teamNewsUrl, detailOf, matchesOf, parseDayRequest, parseMatchRequest, readDay, readMatch, summaryUrl } from "@/services/sports-intel-matches";

const team = (id: string, name: string) => ({ id, displayName: name, shortDisplayName: name, abbreviation: name.slice(0, 3).toUpperCase(), logo: `https://a.espncdn.com/${id}.png` });
const competitor = (side: "home" | "away", id: string, name: string, score: string, extra: object = {}) => ({ homeAway: side, score, team: team(id, name), ...extra });

const fulhamBrentford = {
  events: [{
    id: "401879206", date: "2026-12-12T15:00Z", links: [{ rel: ["summary", "desktop", "event"], href: "https://www.espn.com/soccer/match/_/gameId/401879206" }],
    competitions: [{
      status: { type: { state: "post", completed: true, shortDetail: "FT" } },
      competitors: [competitor("home", "370", "Fulham", "0", { records: [{ summary: "2-7-6" }] }), competitor("away", "337", "Brentford", "2", { winner: true })],
      broadcasts: [{ names: ["Peacock"] }], geoBroadcasts: [{ media: { shortName: "Peacock" } }, { media: { shortName: "Tele" } }],
      venue: { fullName: "Craven Cottage", address: { city: "London" } },
      details: [
        { scoringPlay: true, team: { id: "337" }, clock: { displayValue: "5'" }, athletesInvolved: [{ shortName: "J. Anthony" }] },
        { yellowCard: true, scoringPlay: false, team: { id: "370" }, clock: { displayValue: "9'" }, athletesInvolved: [{ shortName: "J. Cuenca" }] },
        { scoringPlay: true, penaltyKick: true, team: { id: "337" }, clock: { displayValue: "40'" }, athletesInvolved: [{ shortName: "I. Thiago" }] },
        { scoringPlay: true, ownGoal: true, team: { id: "370" }, clock: { displayValue: "60'" }, athletesInvolved: [{ shortName: "K. Tete" }] },
        { redCard: true, team: { id: "370" }, clock: { displayValue: "80'" }, athletesInvolved: [{ shortName: "T. Cairney" }] },
        { redCard: true, team: { id: "370" }, clock: { displayValue: "85'" }, athletesInvolved: [] },
        { scoringPlay: true, shootout: true, team: { id: "370" }, clock: { displayValue: "120'" }, athletesInvolved: [{ shortName: "Shootout" }] },
      ],
    }],
  }, {
    id: "2", date: "2026-12-12T20:00Z",
    competitions: [{ status: { type: { state: "pre", shortDetail: "3:00 PM" } }, competitors: [competitor("home", "1", "A", ""), competitor("away", "2", "B", "")] }],
  }, { id: "3", competitions: [{ competitors: [] }] }],
};

describe("the Scores tab's day", () => {
  it("takes a date within 60 days and up to 80 known leagues, once each", () => {
    const now = new Date("2026-12-13T05:00:00Z");
    const soccer = { sport: "soccer", league: "eng.1" };
    expect(parseDayRequest({ date: "20261213", leagues: [soccer, soccer, { sport: "basketball", league: "nba" }] }, now)).toEqual({ date: "20261213", leagues: [soccer, { sport: "basketball", league: "nba" }] });
    expect(parseDayRequest({ date: "20270130", leagues: [soccer] }, now)).not.toBeNull();
    expect(parseDayRequest({ date: "20270301", leagues: [soccer] }, now)).toBeNull();
    expect(parseDayRequest({ date: "2026-12-13", leagues: [soccer] }, now)).toBeNull();
    expect(parseDayRequest({ date: "20261213", leagues: [] }, now)).toBeNull();
    expect(parseDayRequest({ date: "20261213", leagues: Array(MAX_LEAGUES + 1).fill(soccer) }, now)).toBeNull();
    expect(parseDayRequest({ date: "20261213", leagues: [{ sport: "cricket", league: "ipl" }] }, now)).toBeNull();
    expect(parseDayRequest({ date: "20261213", leagues: [{ sport: "soccer", league: "../x" }] }, now)).toBeNull();
    expect(parseMatchRequest({ sport: "soccer", league: "eng.1", id: "401879206" })).toEqual({ sport: "soccer", league: "eng.1", id: "401879206" });
    expect(parseMatchRequest({ sport: "soccer", league: "eng.1", id: "4018x" })).toBeNull();
    expect(dayUrl({ sport: "basketball", league: "mens-college-basketball" }, "20261213")).toBe("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=20261213&limit=1000&groups=50");
    expect(summaryUrl("soccer", "eng.1", "1")).toBe("https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=1");
    expect(summaryUrl("hockey", "nhl", "1")).toBe("https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=1");
  });

  it("reads each game's teams, score, TV, venue and who scored or was sent off", () => {
    const [done, later, ...rest] = matchesOf(fulhamBrentford, "soccer", "eng.1");
    expect(rest).toEqual([]);
    expect(done).toMatchObject({
      id: "401879206", state: "post", detail: "FT", done: true, tv: ["Peacock", "Tele"], venue: "Craven Cottage, London",
      home: { name: "Fulham", score: 0, record: "2-7-6", winner: false }, away: { name: "Brentford", score: 2, winner: true },
      link: "https://www.espn.com/soccer/match/_/gameId/401879206",
    });
    expect(done!.marks).toEqual([
      { side: "away", clock: "5'", who: "J. Anthony", kind: "goal" }, { side: "away", clock: "40'", who: "I. Thiago", kind: "pen" },
      { side: "home", clock: "60'", who: "K. Tete", kind: "og" }, { side: "home", clock: "80'", who: "T. Cairney", kind: "red" }, { side: "home", clock: "85'", who: "Red card", kind: "red" },
    ]);
    expect(later).toMatchObject({ state: "pre", home: { score: null }, away: { score: null }, tv: [], marks: [] });
  });

  it("reads every league, sharing ESPN's answers, and returns one ESPN did not answer as null", async () => {
    const urls: string[] = [];
    const request = (async (url: string) => {
      urls.push(url);
      return url.includes("/nba/") ? new Response("busy", { status: 503 }) : Response.json(fulhamBrentford);
    }) as typeof fetch;
    const cache = new Map();
    const leagues = [{ sport: "soccer", league: "eng.1" }, { sport: "basketball", league: "nba" }];
    const out = await readDay("20261212", leagues, request, cache, 0);
    expect(out.leagues["soccer/eng.1"]).toHaveLength(2);
    expect(out.leagues["basketball/nba"]).toBeNull();
    await readDay("20261212", leagues, request, cache, 1000);
    expect(urls.filter((u) => u.includes("eng.1"))).toHaveLength(1);
    expect(urls.filter((u) => u.includes("nba"))).toHaveLength(2);
  });
});

describe("one game's details", () => {
  const header = (competitors: object[]) => ({ competitions: [{ date: "2026-12-12T15:00Z", status: { type: { state: "in", shortDetail: "67'" } }, competitors }], links: [{ href: "https://www.espn.com/x" }] });

  it("reads a football game's events, statistics, line-ups, commentary, form and TV", () => {
    const summary = {
      header: header([competitor("home", "370", "Fulham", "0", { linescores: [{ displayValue: "0" }] }), competitor("away", "337", "Brentford", "1", { linescores: [{ displayValue: "1" }] })]),
      gameInfo: { venue: { fullName: "Craven Cottage", address: { city: "London", country: "England" } }, attendance: 27278 },
      broadcasts: [{ type: { shortName: "STREAMING" }, media: { shortName: "Peacock" } }, { type: { shortName: "TV" }, media: { shortName: "Peacock" } }],
      keyEvents: [
        { type: { type: "kickoff" }, clock: { displayValue: "" } },
        { type: { type: "goal---volley" }, team: { id: "337" }, clock: { displayValue: "5'" }, participants: [{ athlete: { displayName: "Jaidon Anthony" } }], text: "Goal! Fulham 0, Brentford 1. Jaidon Anthony (Brentford) left footed shot. Assisted by Keane Lewis-Potter with a cross." },
        { type: { type: "goal" }, team: { id: "370" }, clock: { displayValue: "50'" }, participants: [{ athlete: { displayName: "Raúl Jiménez" } }, { athlete: { displayName: "Alex Iwobi" } }], text: "Goal! Fulham 1, Brentford 1." },
        { type: { type: "yellow-card" }, team: { id: "370" }, clock: { displayValue: "9'" }, participants: [{ athlete: { displayName: "Jorge Cuenca" } }], text: "Jorge Cuenca (Fulham) is shown the yellow card for a bad foul." },
        { type: { type: "substitution" }, team: { id: "370" }, clock: { displayValue: "52'" }, participants: [{ athlete: { displayName: "Gonzalo García" } }, { athlete: { displayName: "César Palacios" } }] },
      ],
      boxscore: { teams: [
        { homeAway: "home", team: { id: "370" }, statistics: [{ name: "possessionPct", label: "Possession", displayValue: "52.5" }, { name: "shotPct", label: "On Target %", displayValue: "0.3" }, { name: "onlyHome", label: "X", displayValue: "1" }] },
        { homeAway: "away", team: { id: "337" }, statistics: [{ name: "possessionPct", label: "Possession", displayValue: "47.5" }, { name: "shotPct", label: "On Target %", displayValue: ".45" }] },
      ] },
      rosters: [
        { homeAway: "home", formation: "4-2-3-1", roster: [{ starter: true, jersey: "1", athlete: { displayName: "Bernd Leno" }, position: { abbreviation: "G" } }, { starter: false, subbedIn: true, jersey: "9", athlete: { displayName: "Gonzalo García" } }] },
        { homeAway: "away", formation: "4-3-3", roster: [{ starter: true, subbedOut: true, jersey: "7", athlete: { displayName: "Keane Lewis-Potter" } }, { starter: true, jersey: "19", athlete: { displayName: "Jaidon Anthony" } }] },
      ],
      commentary: [{ time: { displayValue: "" }, text: "Lineups are announced." }, { time: { displayValue: "5'" }, text: "Goal! Fulham 0, Brentford 1." }],
      lastFiveGames: [{ team: { id: "370" }, events: [{ gameResult: "L" }, { gameResult: "D" }] }, { team: { id: "337" }, events: [{ gameResult: "W" }] }],
      seasonseries: [{ summary: "BRE leads series 2-1-2", events: [{ date: "2026-04-18T11:30:00Z", status: "post", statusType: { completed: true }, competitionName: "English Premier League", competitors: [{ homeAway: "home", score: "0", team: { displayName: "Brentford" } }, { homeAway: "away", score: "1", team: { displayName: "Fulham" } }] },
        { date: "2027-04-18T11:30:00Z", status: "pre", statusType: { completed: false }, competitors: [{ homeAway: "home", score: "0", team: { displayName: "Fulham" } }, { homeAway: "away", score: "0", team: { displayName: "Brentford" } }] }] }],
      standings: { groups: [{ header: "2026-27 English Premier League", standings: { entries: [
        { team: "Fulham", logo: [{ href: "https://a.espncdn.com/f.png" }], stats: [{ name: "rank", displayValue: "14" }, { name: "gamesPlayed", displayValue: "15" }, { name: "wins", displayValue: "2" }, { name: "ties", displayValue: "7" }, { name: "losses", displayValue: "6" }, { name: "pointDifferential", displayValue: "-8" }, { name: "points", displayValue: "13" }] },
        { team: "Arsenal", stats: [{ name: "rank", displayValue: "1" }, { name: "points", displayValue: "34" }] },
      ] } }] },
      pickcenter: [{ details: "FUL -120", overUnder: 2.5, provider: { name: "DraftKings" } }],
      news: { articles: [{ headline: "Brentford win at Fulham", links: { web: { href: "https://www.espn.com/story" } } }] },
    };
    const d = detailOf(summary, "soccer", "eng.1", "401879206");
    expect(d.match).toMatchObject({ id: "401879206", state: "in", detail: "67'", home: { name: "Fulham", score: 0 }, away: { score: 1 }, tv: ["Peacock"], link: "https://www.espn.com/x" });
    expect(d.periods).toEqual({ home: ["0"], away: ["1"] });
    expect(d.info).toEqual([["Venue", "Craven Cottage, London, England"], ["Attendance", "27,278"]]);
    expect(d.tv).toEqual([{ name: "Peacock", kind: "STREAMING" }]);
    expect(d.moments).toEqual([
      { clock: "5'", side: "away", kind: "goal", text: "Jaidon Anthony", assist: "Keane Lewis-Potter" }, { clock: "50'", side: "home", kind: "goal", text: "Raúl Jiménez", assist: "Alex Iwobi" },
      { clock: "9'", side: "home", kind: "yellow", text: "Jorge Cuenca", reason: "bad foul" },
      { clock: "52'", side: "home", kind: "sub", text: "Gonzalo García on for César Palacios" },
    ]);
    expect(d.stats).toEqual([{ label: "Possession", home: "52.5", away: "47.5" }, { label: "On Target %", home: "30", away: "45" }]);
    expect(d.lineups).toEqual({
      home: { formation: "4-2-3-1", starters: [{ name: "Bernd Leno", jersey: "1", pos: "G", off: false, on: false }], subs: [{ name: "Gonzalo García", jersey: "9", pos: null, off: false, on: true, at: "52'" }] },
      away: { formation: "4-3-3", starters: [{ name: "Keane Lewis-Potter", jersey: "7", pos: null, off: true, on: false }, { name: "Jaidon Anthony", jersey: "19", pos: null, off: false, on: false, goals: 1 }], subs: [] },
    });
    expect(d.commentary).toEqual([{ clock: "5'", text: "Goal! Fulham 0, Brentford 1." }, { clock: "", text: "Lineups are announced." }]);
    expect(d.form).toEqual({ home: ["L", "D"], away: ["W"] });
    expect(d.h2h).toBe("BRE leads series 2-1-2");
    expect(d.meetings).toEqual([{ date: "2026-04-18T11:30:00Z", home: "Brentford", away: "Fulham", hs: "0", as: "1", comp: "English Premier League" }]);
    expect(d.table).toEqual({ name: "2026-27 English Premier League", rows: [
      { rank: 1, team: "Arsenal", logo: null, played: "", won: "", drawn: "", lost: "", diff: "", points: "34", mine: false },
      { rank: 14, team: "Fulham", logo: "https://a.espncdn.com/f.png", played: "15", won: "2", drawn: "7", lost: "6", diff: "-8", points: "13", mine: true },
    ] });
    expect(d.line).toBe("FUL -120 · total 2.5 · DraftKings");
    expect(d.news).toEqual([{ headline: "Brentford win at Fulham", link: "https://www.espn.com/story" }]);
    expect(d.box).toBeNull();
    expect(d.leaders).toBeNull();
  });

  it("reads each side's last five from its own view, newest first, and whether it comes in hot or cold", () => {
    const ev = (date: string, homeId: string, hs: string, as: string, result: string, opp: string) => ({ gameDate: date, homeTeamId: homeId, awayTeamId: homeId === "331" ? "9" : "331", homeTeamScore: hs, awayTeamScore: as, gameResult: result, competitionName: "2026-27 English Premier League", opponent: { displayName: opp, logo: "https://a.espncdn.com/i/teamlogos/soccer/500/9.png" } });
    const summary = {
      header: { competitions: [{ date: "2026-12-20T14:00Z", status: { type: { state: "pre" } }, competitors: [{ homeAway: "home", team: { id: "331", displayName: "Brighton & Hove Albion" } }, { homeAway: "away", team: { id: "373", displayName: "Ipswich Town" } }] }] },
      lastFiveGames: [
        { team: { id: "331" }, events: [ev("2026-11-29T14:05Z", "331", "0", "1", "L", "Newcastle United"), ev("2026-12-06T15:00Z", "9", "1", "2", "W", "Fulham"), ev("2026-12-13T15:00Z", "331", "2", "0", "W", "Everton"), ev("2026-11-22T15:00Z", "331", "3", "1", "W", "Wolves")] },
        { team: { id: "373" }, events: [{ gameDate: "2026-12-13T15:00Z", homeTeamId: "373", homeTeamScore: "", awayTeamScore: "", gameResult: "", opponent: { displayName: "X" } }] },
      ],
    };
    const d = detailOf(summary, "soccer", "eng.1", "401878739");
    expect(d.recent!.home.map((r) => [r.opponent, r.home, r.scored, r.conceded, r.result])).toEqual([["Everton", true, 2, 0, "W"], ["Fulham", false, 2, 1, "W"], ["Newcastle United", true, 0, 1, "L"], ["Wolves", true, 3, 1, "W"]]);
    expect(d.recent!.home[0]!.comp).toBe("2026-27 English Premier League");
    expect(d.recent!.home[0]!.opponentLogo).toBe("https://a.espncdn.com/i/teamlogos/soccer/500/9.png");
    // A game ESPN has no score for is left out.
    expect(d.recent!.away).toEqual([]);
    expect(d.momentum!.home).toMatchObject({ form: ["W", "W", "L", "W"], temp: null, label: "2 wins in a row" });
  });

  it("reads a US game's periods, scoring plays, box score, leaders, injuries, officials and win chance", () => {
    const summary = {
      header: header([competitor("home", "2", "Chicago Bears", "14", { linescores: [{ displayValue: "7" }, { displayValue: "7" }] }), competitor("away", "8", "Detroit Lions", "3", { linescores: [{ displayValue: "3" }, { displayValue: "0" }] })]),
      gameInfo: { venue: { fullName: "Soldier Field", address: { city: "Chicago", state: "IL" } }, officials: [{ displayName: "Shawn Smith", position: { displayName: "Referee" } }] },
      plays: [
        { text: "Kickoff", period: { displayValue: "1st Quarter" }, clock: { displayValue: "15:00" }, awayScore: 0, homeScore: 0 },
        { text: "D. Swift 4 yd run", scoringPlay: true, team: { id: "2" }, period: { displayValue: "1st Quarter" }, clock: { displayValue: "8:12" }, awayScore: 0, homeScore: 7 },
      ],
      boxscore: {
        teams: [{ homeAway: "away", statistics: [{ name: "totalYards", label: "Total Yards", displayValue: "201" }] }, { homeAway: "home", statistics: [{ name: "totalYards", label: "Total Yards", displayValue: "310" }] }],
        players: [
          { team: { id: "8" }, statistics: [{ labels: ["C/ATT", "YDS"], athletes: [{ athlete: { shortName: "J. Goff" }, starter: true, stats: ["20/31", "220"] }, { athlete: { shortName: "Bench" }, didNotPlay: true, stats: [] }] }] },
          { team: { id: "2" }, statistics: [{ labels: ["C/ATT", "YDS"], athletes: [{ athlete: { shortName: "C. Williams" }, stats: ["18/25", "250"] }] }] },
        ],
      },
      leaders: [{ team: { id: "2" }, leaders: [{ displayName: "Passing Yards", leaders: [{ displayValue: "250", athlete: { displayName: "Caleb Williams" } }] }] }, { team: { id: "8" }, leaders: [] }],
      injuries: [{ team: { id: "8" }, injuries: [{ status: "Out", athlete: { displayName: "Amon-Ra St. Brown" } }] }],
      winprobability: [{ homeWinPercentage: 0.6 }, { homeWinPercentage: 0.82 }],
      broadcasts: [{ type: { shortName: "TV" }, media: { shortName: "FOX" } }],
    };
    const d = detailOf(summary, "football", "nfl", "5");
    expect(d.periods).toEqual({ home: ["7", "7"], away: ["3", "0"] });
    expect(d.info).toEqual([["Venue", "Soldier Field, Chicago, IL"], ["Officials", "Shawn Smith (Referee)"]]);
    expect(d.moments).toEqual([{ clock: "1st Quarter 8:12", side: "home", kind: "score", text: "D. Swift 4 yd run", score: "0-7" }]);
    expect(d.commentary[0]).toEqual({ clock: "1st Quarter 8:12", text: "D. Swift 4 yd run", score: "0-7" });
    expect(d.stats).toEqual([{ label: "Total Yards", home: "310", away: "201" }]);
    expect(d.box).toEqual({ home: { labels: ["C/ATT", "YDS"], rows: [{ name: "C. Williams", starter: false, stats: ["18/25", "250"] }] }, away: { labels: ["C/ATT", "YDS"], rows: [{ name: "J. Goff", starter: true, stats: ["20/31", "220"] }] } });
    expect(d.leaders).toEqual({ home: [["Passing Yards", "Caleb Williams", "250"]], away: [] });
    expect(d.injuries).toEqual({ home: [], away: [["Amon-Ra St. Brown", "Out"]] });
    expect(d.winChance).toBe(0.82);
    expect(d.tv).toEqual([{ name: "FOX", kind: "TV" }]);
    expect(d.lineups).toBeNull();
  });

  it("reads ESPN's summary from the football host, and returns null when ESPN does not answer", async () => {
    const urls: string[] = [];
    const ok = (async (url: string) => { urls.push(url); return Response.json({ header: header([competitor("home", "1", "A", "1"), competitor("away", "2", "B", "0")]) }); }) as typeof fetch;
    expect((await readMatch("soccer", "eng.1", "9", ok, new Map()))?.match.home.name).toBe("A");
    expect(urls).toEqual(["https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=9"]);
    const down = (async () => new Response("no", { status: 500 })) as typeof fetch;
    expect(await readMatch("soccer", "eng.1", "9", down, new Map())).toBeNull();
  });
});

describe("the Scores tab's latest news", () => {
  const feed = (league: string, list: Array<[string, string, string]>) => ({ articles: list.map(([id, headline, published]) => ({
    id, headline, published, description: "x".repeat(300), byline: "PA",
    images: [{ url: "https://a.espncdn.com/photo/1.jpg" }], links: { web: { href: `http://www.espn.com/${league}/story/${id}` } },
  })) });

  it("takes up to 12 known leagues, once each", () => {
    const nba = { sport: "basketball", league: "nba" };
    expect(parseNewsRequest({ leagues: [nba, nba] })).toEqual([nba]);
    expect(parseNewsRequest({ leagues: Array(MAX_NEWS_LEAGUES + 1).fill(nba) })).toBeNull();
    expect(parseNewsRequest({ leagues: [{ sport: "soccer", league: "a b" }] })).toBeNull();
    expect(parseNewsRequest({})).toBeNull();
    expect(newsUrl(nba)).toBe("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=10");
  });

  it("keeps ESPN's own links and pictures only, over https, and shortens long summaries", () => {
    const [a] = articlesOf(feed("nba", [["1", "Story", "2026-12-13T10:00:00Z"]]), "nba");
    expect(a).toMatchObject({ id: "1", headline: "Story", link: "https://www.espn.com/nba/story/1", image: "https://a.espncdn.com/photo/1.jpg", league: "nba", byline: "PA" });
    expect(a!.summary!.length).toBe(218);
    const bad = articlesOf({ articles: [{ headline: "B", images: [{ url: "https://evil.example/x.jpg" }], links: { web: { href: "javascript:alert(1)" } } }, { headline: "" }] }, "nba");
    expect(bad).toEqual([{ id: "B", headline: "B", summary: null, published: null, image: null, link: null, league: "nba", byline: null }]);
  });

  it("merges the leagues newest first, each story once, and skips a feed ESPN did not answer", async () => {
    const request = (async (url: string) => {
      if (url.includes("/nhl/")) return new Response("busy", { status: 503 });
      return Response.json(url.includes("/nba/")
        ? feed("nba", [["1", "Old", "2026-12-12T10:00:00Z"], ["2", "Shared story", "2026-12-13T09:00:00Z"]])
        : feed("eng.1", [["3", "New", "2026-12-13T12:00:00Z"], ["4", "Shared Story", "2026-12-13T08:00:00Z"]]));
    }) as typeof fetch;
    const out = await readNews([{ sport: "basketball", league: "nba" }, { sport: "soccer", league: "eng.1" }, { sport: "hockey", league: "nhl" }], request, new Map());
    expect(out.articles.map((a) => a.headline)).toEqual(["New", "Shared story", "Old"]);
  });

  it("reads one team's feed newest first, and nothing if ESPN does not answer", async () => {
    const eng = { sport: "soccer", league: "eng.1" };
    expect(teamNewsUrl(eng, "331")).toBe("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?team=331&limit=10");
    const asked: string[] = [];
    const request = (async (url: string) => { asked.push(url); return Response.json(feed("eng.1", [["1", "Older", "2026-12-11T10:00:00Z"], ["2", "Newer", "2026-12-13T16:00:00Z"]])); }) as typeof fetch;
    expect((await readTeamNews(eng, "331", request, new Map())).map((a) => a.headline)).toEqual(["Newer", "Older"]);
    expect(asked).toEqual([teamNewsUrl(eng, "331")]);
    expect(await readTeamNews(eng, "331", (async () => new Response("busy", { status: 503 })) as typeof fetch, new Map())).toEqual([]);
  });
});
