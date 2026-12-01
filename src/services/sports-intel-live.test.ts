import { describe, expect, it } from "vitest";

import { snapshotResponse } from "@/services/sports-intel-dashboard";
import { absencesOf, american, liveGameOf, MAX_GAMES, parseLiveRequest, pricesOf, readLiveGames } from "@/services/sports-intel-live";

const header = (state = "pre") => ({
  competitions: [{
    date: "2026-12-05T20:00Z",
    status: { type: { state, shortDetail: state === "pre" ? "12/5 - 3:00 PM EST" : "2nd Half" } },
    competitors: [{ team: { id: "1" }, homeAway: "home" }, { team: { id: "2" }, homeAway: "away" }],
  }],
});
const entry = {
  homeTeamOdds: { moneyLine: -400, spreadOdds: -110 }, awayTeamOdds: { moneyLine: 1000, spreadOdds: -110 }, drawOdds: { moneyLine: 475 },
  overUnder: 2.5, overOdds: -125, underOdds: 100, spread: -1.5,
  pointSpread: { home: { close: { line: "-1.5" } } },
  moneyline: { home: { open: { odds: "-350" } }, away: { open: { odds: "+900" } }, draw: { open: { odds: "+450" } } },
};

describe("the Sports Intel live check", () => {
  it("reads American prices as the collectors do", () => {
    expect(american(-400)).toBe(1.25);
    expect(american("+230")).toBe(3.3);
    expect(american("EVEN")).toBe(2);
    expect(american("")).toBeNull();
    expect(american("n/a")).toBeNull();
  });

  it("accepts only plain games, and not too many", () => {
    expect(parseLiveRequest({ games: [{ id: "401", sport: "soccer", league: "esp.1" }] })).toEqual([{ id: "401", sport: "soccer", league: "esp.1" }]);
    expect(parseLiveRequest({ games: [{ id: "401", sport: "soccer", league: "../../evil" }] })).toBeNull();
    expect(parseLiveRequest({ games: [{ id: "401?x=1", sport: "soccer", league: "esp.1" }] })).toBeNull();
    expect(parseLiveRequest({ games: [{ id: "401", sport: "curling", league: "x" }] })).toBeNull();
    expect(parseLiveRequest({ games: [] })).toBeNull();
    expect(parseLiveRequest({ games: Array.from({ length: MAX_GAMES + 1 }, (_, i) => ({ id: String(i), sport: "basketball", league: "nba" })) })).toBeNull();
    expect(parseLiveRequest(null)).toBeNull();
  });

  it("reads football's three-way prices, the handicap, the total and the opening prices", () => {
    const prices = pricesOf({ odds: [entry] }, "soccer")!;
    expect(prices).toMatchObject({ H: 1.25, D: 5.75, A: 11, line: 2.5, over: 1.8, under: 2, hcap: -1.5, open: { H: 1 + 100 / 350, D: 5.5, A: 10 } });
    expect(prices.hcap_home).toBeCloseTo(1.909, 3);
  });

  it("reads two-way prices for the American sports, and none when there are none", () => {
    expect(pricesOf({ pickcenter: [{ ...entry, drawOdds: undefined }] }, "basketball")).toMatchObject({ H: 1.25, A: 11 });
    expect(pricesOf({ pickcenter: [{ homeTeamOdds: {}, awayTeamOdds: {} }] }, "basketball")).toBeNull();
    expect(pricesOf({}, "soccer")).toBeNull();
  });

  it("lists players out or doubtful by side, and nothing else", () => {
    const summary = {
      header: header(),
      injuries: [{ team: { id: "1" }, injuries: [{ athlete: { displayName: "Star" }, status: "Out" }, { athlete: { displayName: "Bench" }, status: "Day-To-Day" }] },
        { team: { id: "2" }, injuries: [{ athlete: { displayName: "Keeper" }, status: "Doubtful" }] }],
    };
    expect(absencesOf(summary)).toEqual({ home: [["Star", "Out"]], away: [["Keeper", "Doubtful"]] });
    expect(absencesOf({})).toBeNull();
  });

  it("says whether a game has begun", () => {
    const game = liveGameOf({ header: header("in"), odds: [entry] }, "soccer");
    expect(game).toMatchObject({ state: "in", detail: "2nd Half", kickoff: "2026-12-05T20:00Z" });
  });

  it("reads each game once, from ESPN only, and returns a game it could not read as unread", async () => {
    const urls: string[] = [];
    const request = (async (url: string) => {
      urls.push(url);
      if (url.includes("event=2")) return new Response("busy", { status: 503 });
      return Response.json({ header: header(), odds: [entry] });
    }) as typeof fetch;
    const out = await readLiveGames([{ id: "1", sport: "soccer", league: "esp.1" }, { id: "1", sport: "soccer", league: "esp.1" }, { id: "2", sport: "basketball", league: "nba" }], request);
    expect(urls).toEqual(["https://site.web.api.espn.com/apis/site/v2/sports/soccer/esp.1/summary?event=1", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=2"]);
    expect(out.games["1"]?.state).toBe("pre");
    expect(out.games["2"]).toEqual({ state: null, detail: null, kickoff: null, prices: null, out: null });
  });

  it("lets the page ask this site, and only this site", () => {
    const policy = snapshotResponse({ state: "ready", html: "", builtAt: new Date() }).headers.get("content-security-policy");
    expect(policy).toContain("connect-src 'self'");
  });
});
