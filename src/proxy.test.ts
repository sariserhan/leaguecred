import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sql: vi.fn(), session: vi.fn(), fetch: vi.fn() }));
vi.mock("@/db", () => ({ sqlClient: mocks.sql }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.session } } }));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const request = new NextRequest("https://example.org/leagues", { headers: { cookie: "private=value" } });

it("coalesces public checks without forwarding visitor cookies or querying Postgres in proxy", async () => {
  mocks.fetch.mockResolvedValue(Response.json(false));
  const { proxy } = await import("./proxy");
  await Promise.all([proxy(request), proxy(request)]);
  expect((await proxy(request)).status).toBe(200);
  expect(mocks.fetch).toHaveBeenCalledOnce();
  const [url, options] = mocks.fetch.mock.calls[0];
  expect(url).toBe("https://www.leaguecred.com/api/maintenance-status");
  expect(options.headers).toBeUndefined();
  expect(mocks.sql).not.toHaveBeenCalled();
  expect(mocks.session).not.toHaveBeenCalled();
});

it("redirects visitors during maintenance, permits admins and reopens without a stale redirect", async () => {
  mocks.fetch.mockResolvedValueOnce(Response.json(true)).mockResolvedValueOnce(Response.json(true))
    .mockResolvedValueOnce(Response.json(false));
  mocks.session.mockResolvedValueOnce(null).mockResolvedValueOnce({ user: { id: "admin" } });
  mocks.sql.mockResolvedValue([{ role: "admin" }]);
  const { proxy } = await import("./proxy");
  expect((await proxy(request)).headers.get("location")).toBe("https://example.org/maintenance");
  expect((await proxy(request)).status).toBe(200);
  expect((await proxy(request)).status).toBe(200);
  expect(mocks.session).toHaveBeenCalledTimes(2);
});
