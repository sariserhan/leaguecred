import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { isSameOrigin, pageOf, readSportsIntelDashboard, snapshotResponse, startSportsIntelDay, triggerSportsIntelRun } from "@/services/sports-intel-dashboard";

function github(runs: Array<{ status: string }>, dispatchStatus = 204) {
  const calls: Array<{ url: string; method: string }> = [];
  const request = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET" });
    if (url.endsWith("/dispatches")) return new Response(null, { status: dispatchStatus });
    return Response.json({ workflow_runs: runs });
  }) as typeof fetch;
  return { calls, request };
}

describe("the Sports Intel dashboard", () => {
  it("serves the newest page, never cached, indexed or framed", async () => {
    const response = snapshotResponse({ state: "ready", html: "<p>page</p>", builtAt: new Date() });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<p>page</p>");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("content-security-policy")).toContain("img-src https://r2.thesportsdb.com");
  });

  it("says why there is nothing to show", async () => {
    const response = snapshotResponse({ state: "empty" });

    expect(response.status).toBe(503);
    expect(await response.text()).toContain("No snapshot yet");
  });

  it("does not connect anywhere without its own login", async () => {
    expect(await readSportsIntelDashboard(undefined)).toEqual({ state: "unconfigured" });
  });

  it("starts a run only when none is going or queued", async () => {
    const idle = github([{ status: "completed" }]);
    expect(await triggerSportsIntelRun("token", idle.request)).toBe("started");
    expect(idle.calls.map((call) => call.method)).toEqual(["GET", "POST"]);

    const queued = github([{ status: "queued" }, { status: "completed" }]);
    expect(await triggerSportsIntelRun("token", queued.request)).toBe("busy");
    expect(queued.calls.some((call) => call.method === "POST")).toBe(false);

    expect(await triggerSportsIntelRun("token", github([], 403).request)).toBe("failed");
    expect(await triggerSportsIntelRun(undefined, idle.request)).toBe("unconfigured");
  });

  it("takes a form post only from this site", () => {
    expect(isSameOrigin(new Headers({ origin: "https://www.leaguecred.com", host: "www.leaguecred.com" }))).toBe(true);
    expect(isSameOrigin(new Headers({ origin: "https://evil.example", host: "www.leaguecred.com" }))).toBe(false);
    expect(isSameOrigin(new Headers({ host: "www.leaguecred.com" }))).toBe(false);
  });

  it("reads a saved page in either form", () => {
    expect(pageOf({ html: "<p>old</p>", html_gz: null })).toBe("<p>old</p>");
    expect(pageOf({ html: null, html_gz: gzipSync("<p>new ✓</p>") })).toBe("<p>new ✓</p>");
  });

  it("starts each daily run once, on time, and leaves a day that already has one", async () => {
    const calls: string[] = [];
    const runsToday: Record<string, number> = { "daily-picks.yml": 0, "daily-collect.yml": 1 };
    const request = (async (url: string, init?: RequestInit) => {
      const workflow = /workflows\/([^/]+)\//.exec(url)![1]!;
      calls.push(`${init?.method ?? "GET"} ${workflow}${url.includes("created=%3E%3D2026-12-02") ? " today" : ""}`);
      if (url.endsWith("/dispatches")) return new Response(null, { status: 204 });
      return Response.json({ total_count: runsToday[workflow] });
    }) as typeof fetch;

    expect(await startSportsIntelDay("token", new Date("2026-12-02T03:00Z"), request)).toEqual({ state: "checked", workflows: { "daily-picks.yml": "not-due", "daily-collect.yml": "not-due", "midday-refresh.yml": "not-due" } });
    expect(calls).toEqual([]);

    expect(await startSportsIntelDay("token", new Date("2026-12-02T05:00Z"), request)).toEqual({ state: "checked", workflows: { "daily-picks.yml": "started", "daily-collect.yml": "already-today", "midday-refresh.yml": "not-due" } });
    expect(calls).toEqual(["GET daily-picks.yml today", "POST daily-picks.yml", "GET daily-collect.yml today"]);

    const refused = (async (url: string) => (url.endsWith("/dispatches") ? new Response(null, { status: 403 }) : Response.json({ total_count: 0 }))) as typeof fetch;
    await expect(startSportsIntelDay("token", new Date("2026-12-02T04:00Z"), refused)).rejects.toThrow(/403 starting daily-picks.yml/);
    expect(await startSportsIntelDay(undefined)).toEqual({ state: "unconfigured" });
  });

  it("starts the midday refreshes on time, one an hour, counting only the ones it started", async () => {
    const calls: string[] = [];
    let dispatched = 1;
    const request = (async (url: string, init?: RequestInit) => {
      if (!url.includes("midday-refresh")) return url.endsWith("/dispatches") ? new Response(null, { status: 204 }) : Response.json({ total_count: 1 });
      calls.push(`${init?.method ?? "GET"}${url.includes("event=workflow_dispatch") ? " dispatched" : ""}`);
      if (url.endsWith("/dispatches")) { dispatched += 1; return new Response(null, { status: 204 }); }
      return Response.json({ total_count: dispatched });
    }) as typeof fetch;
    const at = async (time: string) => (await startSportsIntelDay("token", new Date(`2026-12-02T${time}Z`), request) as { workflows: Record<string, string> }).workflows["midday-refresh.yml"];

    expect(await at("09:30")).toBe("not-due");
    expect(calls).toEqual([]);
    expect(await at("10:05")).toBe("already-today");       // one started on demand today already
    expect(await at("13:05")).toBe("started");
    expect(await at("13:30")).toBe("already-today");
    expect(await at("19:05")).toBe("started");              // 16 and 18 were missed: caught up one an hour
    expect(await at("20:05")).toBe("started");
    expect(await at("21:05")).toBe("started");
    expect(await at("22:05")).toBe("already-today");        // five a day
    expect(calls.filter((c) => c === "POST")).toHaveLength(4);
  });
});
