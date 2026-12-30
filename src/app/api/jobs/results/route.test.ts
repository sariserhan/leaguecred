import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const jobs = vi.hoisted(() => ({
  due: vi.fn(), sync: vi.fn(), settle: vi.fn(), dispatch: vi.fn(),
}));
vi.mock("@/lib/env", () => ({ serverEnv: { cronSecret: "test" } }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/services/result-sync", () => ({ hasHourlyWork: jobs.due, synchronizeMatchResults: jobs.sync }));
vi.mock("@/services/settlement", () => ({ settlePendingPicks: jobs.settle }));
vi.mock("@/services/sports-intel-dashboard", () => ({ startSportsIntelDay: jobs.dispatch }));

function request(method = "GET") {
  return new Request("https://example.org/api/jobs/results", { method, headers: { authorization: "Bearer test" } });
}

beforeEach(() => { vi.resetAllMocks(); });

it("authenticates before checking the database", async () => {
  expect((await GET(new Request("https://example.org/"))).status).toBe(401);
  expect(jobs.due).not.toHaveBeenCalled();
  expect(jobs.dispatch).not.toHaveBeenCalled();
});

it("still dispatches Sports Intel on a quiet hour", async () => {
  jobs.due.mockResolvedValue(false);
  const response = await GET(request());
  expect(await response.json()).toMatchObject({ ok: true, settlement: { candidates: 0, settled: 0 } });
  expect(jobs.sync).not.toHaveBeenCalled();
  expect(jobs.settle).not.toHaveBeenCalled();
  expect(jobs.dispatch).toHaveBeenCalledOnce();
});

it.each(["due", "probe failure", "manual"])("runs the full chain for %s", async (scenario) => {
  if (scenario === "probe failure") jobs.due.mockRejectedValue(new Error("unavailable"));
  else jobs.due.mockResolvedValue(scenario === "due");
  if (scenario === "manual") {
    await POST(request("POST"));
    expect(jobs.due).not.toHaveBeenCalled();
  } else await GET(request());
  expect(jobs.sync).toHaveBeenCalledBefore(jobs.settle);
  expect(jobs.settle).toHaveBeenCalledBefore(jobs.dispatch);
  expect(jobs.dispatch).toHaveBeenCalledOnce();
});
