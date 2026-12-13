import { describe, expect, it } from "vitest";

import { MAX_BOARDS, SHARE_MS, eventsOf, parseScoresRequest, readScores, scoreboardUrl } from "@/services/sports-intel-scores";

const NOW = new Date("2026-12-11T18:00:00Z");
const competitor = (homeAway: string, name: string, score?: string) => ({ homeAway, team: { displayName: name }, ...(score === undefined ? {} : { score }) });
const event = (id: string, state: string, detail: string, completed: boolean, hs?: string, as?: string) => ({
  id, date: "2026-12-11T15:00Z",
  competitions: [{ status: { type: { state, shortDetail: detail, completed } }, competitors: [competitor("away", "Everton", as), competitor("home", "Arsenal", hs)] }],
});

describe("live scores for the Sports Intel page", () => {
  it("takes up to 30 scoreboards near today, once each", () => {
    const nba = { sport: "basketball", league: "nba", date: "20261211" };
    expect(parseScoresRequest({ boards: [nba, nba, { sport: "soccer", league: "eng.1", date: "20261210" }] }, NOW)).toEqual([nba, { sport: "soccer", league: "eng.1", date: "20261210" }]);
    const bad = [null, {}, { boards: [] }, { boards: Array.from({ length: MAX_BOARDS + 1 }, () => nba) },
      { boards: [{ ...nba, sport: "cricket" }] }, { boards: [{ ...nba, league: "../x" }] }, { boards: [{ ...nba, date: "2026-12-11" }] },
      { boards: [{ ...nba, date: "20261201" }] }, { boards: [{ ...nba, date: 20261211 }] }];
    for (const body of bad) expect(parseScoresRequest(body, NOW)).toBeNull();
  });

  it("reads each game's state, ESPN's short status and the score once it has started", () => {
    const board = { events: [event("1", "post", "FT", true, "2", "1"), event("2", "in", "67'", false, "0", "0"), event("3", "pre", "3:00 PM", false, "0", "0"), { id: "4" }] };
    expect(eventsOf(board)).toEqual([
      { id: "1", home: "Arsenal", away: "Everton", kickoff: "2026-12-11T15:00Z", state: "post", detail: "FT", done: true, hs: 2, as: 1 },
      { id: "2", home: "Arsenal", away: "Everton", kickoff: "2026-12-11T15:00Z", state: "in", detail: "67'", done: false, hs: 0, as: 0 },
      { id: "3", home: "Arsenal", away: "Everton", kickoff: "2026-12-11T15:00Z", state: "pre", detail: "3:00 PM", done: false, hs: null, as: null },
    ]);
    // Postponed: over, but not completed, so the page settles nothing.
    expect(eventsOf({ events: [event("5", "post", "Postponed", false)] })[0]).toMatchObject({ done: false, hs: null });
    expect(eventsOf(null)).toEqual([]);
  });

  it("reads ESPN's scoreboards only, the whole college division, and returns one it could not read as null", async () => {
    expect(scoreboardUrl({ sport: "basketball", league: "mens-college-basketball", date: "20261211" })).toBe("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=20261211&limit=1000&groups=50");
    const urls: string[] = [];
    const request = (async (url: string) => {
      urls.push(url);
      return url.includes("/nba/") ? new Response("busy", { status: 503 }) : Response.json({ events: [event("1", "post", "FT", true, "2", "1")] });
    }) as typeof fetch;
    const out = await readScores([{ sport: "soccer", league: "eng.1", date: "20261211" }, { sport: "basketball", league: "nba", date: "20261211" }], request, new Map());
    expect(urls).toEqual(["https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=20261211&limit=1000", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261211&limit=1000"]);
    expect(out.boards["soccer/eng.1/20261211"]).toMatchObject([{ id: "1", hs: 2, as: 1, done: true }]);
    expect(out.boards["basketball/nba/20261211"]).toBeNull();
  });

  it("shares a scoreboard read for 45 seconds, but tries one that failed again", async () => {
    let calls = 0, fail = true;
    const request = (async (url: string) => {
      calls += 1;
      if (url.includes("/nba/") && fail) return new Response("busy", { status: 503 });
      return Response.json({ events: [event("1", "in", "67'", false, "1", "0")] });
    }) as typeof fetch;
    const boards = [{ sport: "soccer", league: "eng.1", date: "20261211" }, { sport: "basketball", league: "nba", date: "20261211" }];
    const cache = new Map();
    const t = Date.parse("2026-12-11T15:00:00Z");
    await Promise.all([readScores(boards, request, cache, t), readScores(boards, request, cache, t)]);
    expect(calls).toBe(2); // the two tabs share both reads, even the one under way
    fail = false;
    const later = await readScores(boards, request, cache, t + 10_000);
    expect(calls).toBe(3); // eng.1 from the shared read; nba failed, so it is read again
    expect(later.boards["basketball/nba/20261211"]).toMatchObject([{ id: "1" }]);
    await readScores(boards, request, cache, t + 10_000 + SHARE_MS);
    expect(calls).toBe(5); // both read afresh once 45 seconds have passed
  });
});
