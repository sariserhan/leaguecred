import { gunzipSync } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";
import { feed, upstream } from "./sports-intel-feed";
import { LEAGUES } from "./sports-intel-feed-catalog";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("accepts the catalog and rejects arbitrary paths, leagues and query strings", () => {
  for (const l of LEAGUES) expect(upstream("/v1/site/apis/site/v2/sports/"+l.s+"/"+l.l+"/scoreboard")).toBeTruthy();
  expect(upstream("/v1/site/apis/site/v2/sports/football/nfl/teams/4/depthcharts")).toBe("https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/4/depthcharts");
  for (const path of ["//example.com", "/v1/site/apis/site/v2/sports/soccer/nba/news", "/v1/site/apis/site/v2/sports/soccer/eng.1/news?url=https://example.com"])
    expect(upstream(path)).toBeNull();
});

it("authenticates before cache hits, retries failures and coalesces simultaneous reads", async () => {
  const token = "test".repeat(12);
  const url = "https://example.org/v1/web/apis/site/v2/sports/soccer/eng.1/summary?event=123";
  const read = () => feed(new Request(url,{headers:{authorization:"Bearer "+token}}));
  vi.stubEnv("SPORTS_INTEL_FEED_TOKEN", token);
  const source = vi.fn().mockResolvedValueOnce(new Response(null,{status:403})).mockResolvedValueOnce(Response.json({id:123}));
  vi.stubGlobal("fetch",source);
  expect((await read()).status).toBe(502);
  const replies = await Promise.all([read(),read()]);
  expect(await replies[0].json()).toEqual({id:123});
  expect((await read()).headers.get("x-intel-cache")).toBe("hit");
  expect((await feed(new Request(url))).status).toBe(401);
  expect(source).toHaveBeenCalledTimes(2);
  expect(source.mock.calls[1][1].headers).toEqual({Accept:"application/json"});
});

it("only accepts authenticated, fixed reference actions", async () => {
  const token = "test".repeat(12);
  vi.stubEnv("SPORTS_INTEL_FEED_TOKEN", token);
  const url = "https://example.org/v1/site/reference/coaches";
  expect((await feed(new Request(url))).status).toBe(401);
  expect((await feed(new Request(url+"?query=custom",{headers:{authorization:"Bearer "+token}}))).status).toBe(400);
});

it("compresses an answer over the response limit, and leaves smaller ones as they are", async () => {
  const token = "test".repeat(12);
  vi.stubEnv("SPORTS_INTEL_FEED_TOKEN", token);
  const read = (month: string) => feed(new Request("https://example.org/v1/site/apis/site/v2/sports/hockey/nhl/scoreboard?dates="+month,{headers:{authorization:"Bearer "+token}}));
  const big = { events: ["game ".repeat(1_200_000)] };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(big)).mockResolvedValueOnce(Response.json({events:[]})));
  const reply = await read("202612");
  expect(reply.status).toBe(200);
  expect(reply.headers.get("content-encoding")).toBe("gzip");
  const bytes = Buffer.from(await reply.arrayBuffer());
  expect(bytes.length).toBeLessThan(4_400_000);
  expect(JSON.parse(gunzipSync(bytes).toString())).toEqual(big);
  const small = await read("202608");
  expect(small.headers.get("content-encoding")).toBeNull();
  expect(await small.json()).toEqual({events:[]});
});
