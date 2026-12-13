import { describe, expect, it } from "vitest";

import { MAX_LEAGUES, dayUrl, detailOf, matchesOf, parseDayRequest, parseMatchRequest, readDay, readMatch, summaryUrl } from "@/services/sports-intel-matches";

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
      { side: "home", clock: "60'", who: "K. Tete", kind: "og" }, { side: "home", clock: "80'", who: "T. Cairney", kind: "red" },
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
        { type: { type: "goal---volley" }, team: { id: "337" }, clock: { displayValue: "5'" }, participants: [{ athlete: { displayName: "Jaidon Anthony" } }] },
        { type: { type: "yellow-card" }, team: { id: "370" }, clock: { displayValue: "9'" }, participants: [{ athlete: { displayName: "Jorge Cuenca" } }] },
        { type: { type: "substitution" }, team: { id: "370" }, clock: { displayValue: "52'" }, participants: [{ athlete: { displayName: "Gonzalo García" } }, { athlete: { displayName: "César Palacios" } }] },
      ],
      boxscore: { teams: [
        { homeAway: "home", team: { id: "370" }, statistics: [{ name: "possessionPct", label: "Possession", displayValue: "52.5" }, { name: "shotPct", label: "On Target %", displayValue: "0.3" }, { name: "onlyHome", label: "X", displayValue: "1" }] },
        { homeAway: "away", team: { id: "337" }, statistics: [{ name: "possessionPct", label: "Possession", displayValue: "47.5" }, { name: "shotPct", label: "On Target %", displayValue: ".45" }] },
      ] },
      rosters: [
        { homeAway: "home", formation: "4-2-3-1", roster: [{ starter: true, jersey: "1", athlete: { displayName: "Bernd Leno" }, position: { abbreviation: "G" } }, { starter: false, subbedIn: true, jersey: "9", athlete: { displayName: "Gonzalo García" } }] },
        { homeAway: "away", formation: "4-3-3", roster: [{ starter: true, subbedOut: true, jersey: "7", athlete: { displayName: "Keane Lewis-Potter" } }] },
      ],
      commentary: [{ time: { displayValue: "" }, text: "Lineups are announced." }, { time: { displayValue: "5'" }, text: "Goal! Fulham 0, Brentford 1." }],
      lastFiveGames: [{ team: { id: "370" }, events: [{ gameResult: "L" }, { gameResult: "D" }] }, { team: { id: "337" }, events: [{ gameResult: "W" }] }],
      seasonseries: [{ summary: "BRE leads series 2-1-2" }],
      pickcenter: [{ details: "FUL -120", overUnder: 2.5, provider: { name: "DraftKings" } }],
      news: { articles: [{ headline: "Brentford win at Fulham", links: { web: { href: "https://www.espn.com/story" } } }] },
    };
    const d = detailOf(summary, "soccer", "eng.1", "401879206");
    expect(d.match).toMatchObject({ id: "401879206", state: "in", detail: "67'", home: { name: "Fulham", score: 0 }, away: { score: 1 }, tv: ["Peacock"], link: "https://www.espn.com/x" });
    expect(d.periods).toEqual({ home: ["0"], away: ["1"] });
    expect(d.info).toEqual([["Venue", "Craven Cottage, London, England"], ["Attendance", "27,278"]]);
    expect(d.tv).toEqual([{ name: "Peacock", kind: "STREAMING" }]);
    expect(d.moments).toEqual([
      { clock: "5'", side: "away", kind: "goal", text: "Jaidon Anthony" }, { clock: "9'", side: "home", kind: "yellow", text: "Jorge Cuenca" },
      { clock: "52'", side: "home", kind: "sub", text: "Gonzalo García on for César Palacios" },
    ]);
    expect(d.stats).toEqual([{ label: "Possession", home: "52.5", away: "47.5" }, { label: "On Target %", home: "30", away: "45" }]);
    expect(d.lineups).toEqual({
      home: { formation: "4-2-3-1", starters: [{ name: "Bernd Leno", jersey: "1", pos: "G", off: false, on: false }], subs: [{ name: "Gonzalo García", jersey: "9", pos: null, off: false, on: true }] },
      away: { formation: "4-3-3", starters: [{ name: "Keane Lewis-Potter", jersey: "7", pos: null, off: true, on: false }], subs: [] },
    });
    expect(d.commentary).toEqual([{ clock: "5'", text: "Goal! Fulham 0, Brentford 1." }, { clock: "", text: "Lineups are announced." }]);
    expect(d.form).toEqual({ home: ["L", "D"], away: ["W"] });
    expect(d.h2h).toBe("BRE leads series 2-1-2");
    expect(d.line).toBe("FUL -120 · total 2.5 · DraftKings");
    expect(d.news).toEqual([{ headline: "Brentford win at Fulham", link: "https://www.espn.com/story" }]);
    expect(d.box).toBeNull();
    expect(d.leaders).toBeNull();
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
