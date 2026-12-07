import { gunzipSync } from "node:zlib";

import postgres from "postgres";

import { serverEnv } from "@/lib/env";

/**
 * The private Sports Intel dashboard, a separate research project's page.
 *
 * Its daily run saves the rendered page into its own database, and this reads
 * the newest copy through a login that can see that one table and nothing
 * else. LeagueCred's own data never goes the other way.
 */
export type SportsIntelSnapshot =
  | { state: "ready"; html: string; builtAt: Date }
  | { state: "empty" }
  | { state: "unconfigured" };

let shared: ReturnType<typeof postgres> | null = null;
/** One small connection to the other database for this instance, through LeagueCred's own login there. */
export function sportsIntelClient(url: string) {
  shared ??= postgres(url, { max: 1, idle_timeout: 20, connect_timeout: 10, prepare: false });
  return shared;
}
/** The newest page this instance has read. A page is about 2.5 MB and changes once a day. */
let cached: { id: string; html: string; builtAt: Date } | null = null;

type SnapshotRow = { html: string | null; html_gz?: Uint8Array | null };

/** A saved page as HTML. Sports Intel stores new pages gzipped (its migration 0019); older rows hold text. */
export function pageOf(row: SnapshotRow) {
  return row.html_gz ? gunzipSync(row.html_gz).toString("utf8") : (row.html ?? "");
}

/**
 * The newest page. Each view first asks only which page is newest, a few bytes,
 * and fetches the page itself only when it changed, so viewing the admin page
 * does not spend the other project's database transfer allowance each time.
 */
export async function readSportsIntelDashboard(url = serverEnv.sportsIntelDashboardUrl): Promise<SportsIntelSnapshot> {
  if (!url) return { state: "unconfigured" };
  const client = sportsIntelClient(url);

  const [newest] = await client<Array<{ id: string; built_at: Date }>>`
    select id::text, built_at from dashboard_snapshots order by built_at desc limit 1`;
  if (!newest) return { state: "empty" };
  if (cached?.id !== newest.id) {
    // select *, not a column list: it works before and after html_gz exists.
    const [row] = await client<Array<SnapshotRow>>`select * from dashboard_snapshots where id = ${newest.id}`;
    if (!row) return { state: "empty" };
    cached = { id: newest.id, html: pageOf(row), builtAt: newest.built_at };
  }
  return { state: "ready", html: cached.html, builtAt: cached.builtAt };
}

/**
 * The page carries licensed odds, so it is never cached, indexed or framed, and
 * its own inline script and styles are the only thing it may run.
 */
const HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; " +
    // Logos, from the same hosts the site's own images use (next.config.ts).
    "img-src https://r2.thesportsdb.com https://www.thesportsdb.com https://media.api-sports.io https://crests.football-data.org https://upload.wikimedia.org https://a.espncdn.com; " +
    // The page's Run now button posts back to this site, and nowhere else; its Evaluate
    // button asks this site (never ESPN directly) for the slip's live prices.
    "form-action 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
};

const NOTICES: Record<Exclude<SportsIntelSnapshot["state"], "ready">, string> = {
  unconfigured: "SPORTS_INTEL_DASHBOARD_URL is not set, so there is nothing to show.",
  empty: "No snapshot yet. The next Sports Intel daily run saves one.",
};

export function snapshotResponse(snapshot: SportsIntelSnapshot) {
  if (snapshot.state === "ready") return new Response(snapshot.html, { headers: HEADERS });

  const page = `<!doctype html><meta charset="utf-8"><title>Sports Intel</title><p style="font:15px system-ui;margin:40px">${NOTICES[snapshot.state]}</p>`;
  return new Response(page, { status: 503, headers: HEADERS });
}

const REPOSITORY = "sariserhan/sports-intel";
const WORKFLOW = "daily-collect.yml";

export type RunState = "started" | "busy" | "failed" | "too-soon" | "unconfigured";

const githubHeaders = (token: string) => ({ Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" });
const workflowUrl = (workflow: string) => `https://api.github.com/repos/${REPOSITORY}/actions/workflows/${workflow}`;

/**
 * Starts Sports Intel's daily collection, unless a run is already going or queued.
 * The token is fine-grained to that one repository's Actions, so this is all it can do.
 */
export async function triggerSportsIntelRun(token = serverEnv.sportsIntelGithubToken, request: typeof fetch = fetch): Promise<RunState> {
  if (!token) return "unconfigured";
  const headers = githubHeaders(token);
  const base = workflowUrl(WORKFLOW);
  try {
    const recent = await request(`${base}/runs?per_page=5`, { headers, cache: "no-store" });
    if (!recent.ok) return "failed";
    const { workflow_runs: runs } = (await recent.json()) as { workflow_runs: Array<{ status: string }> };
    if (runs.some((run) => run.status !== "completed")) return "busy";
    const dispatched = await request(`${base}/dispatches`, { method: "POST", headers, body: JSON.stringify({ ref: "main" }) });
    return dispatched.status === 204 ? "started" : "failed";
  } catch (error) {
    console.error("Could not start the Sports Intel run.", error);
    return "failed";
  }
}

/**
 * Sports Intel's two daily workflows and the UTC hour from which each is due.
 * GitHub's own schedule for them has fired 7 to 18 hours late, after the day's
 * first games, so LeagueCred's hourly job starts them instead.
 */
export const SPORTS_INTEL_DAILY = [
  { workflow: "daily-picks.yml", fromHour: 4 },
  { workflow: "daily-collect.yml", fromHour: 5 },
] as const;

export type DailyState = "not-due" | "already-today" | "started";

/**
 * Starts each daily workflow that is due and has no run today, whatever that
 * run's outcome. So a day gets one on-time run from here, and a failed one gets
 * one retry from GitHub's late schedule (which skips itself after a success),
 * never a run every hour. A dispatch GitHub refuses throws, so the job reports it.
 */
export async function startSportsIntelDay(token = serverEnv.sportsIntelGithubToken, now = new Date(), request: typeof fetch = fetch) {
  if (!token) return { state: "unconfigured" as const };
  const headers = githubHeaders(token);
  const today = now.toISOString().slice(0, 10);
  const out: Record<string, DailyState> = {};
  for (const { workflow, fromHour } of SPORTS_INTEL_DAILY) {
    if (now.getUTCHours() < fromHour) { out[workflow] = "not-due"; continue; }
    const runs = await request(`${workflowUrl(workflow)}/runs?per_page=1&created=${encodeURIComponent(`>=${today}`)}`, { headers, cache: "no-store" });
    if (!runs.ok) throw new Error(`GitHub answered ${runs.status} listing ${workflow} runs.`);
    const { total_count: count } = (await runs.json()) as { total_count: number };
    if (count > 0) { out[workflow] = "already-today"; continue; }
    const dispatched = await request(`${workflowUrl(workflow)}/dispatches`, { method: "POST", headers, body: JSON.stringify({ ref: "main" }) });
    if (dispatched.status !== 204) throw new Error(`GitHub answered ${dispatched.status} starting ${workflow}.`);
    out[workflow] = "started";
  }
  out[SPORTS_INTEL_REFRESH.workflow] = await startRefresh(headers, now, today, request);
  return { state: "checked" as const, workflows: out };
}

/**
 * Sports Intel's midday refresh, which rebuilds the page from the newest prices and
 * line-ups, and the UTC hours of its five runs a day. GitHub fires its schedule for
 * these about eight hours late, so the day's refreshes all landed in the evening.
 */
export const SPORTS_INTEL_REFRESH = { workflow: "midday-refresh.yml", hours: [10, 13, 16, 18, 19] } as const;

/**
 * Starts one refresh when fewer have been started on demand today than the slots
 * that have come round, so a slot missed is caught up the next hour, one at a time.
 * Runs from GitHub's late schedule are not counted: the workflow skips those itself
 * once the day has had five.
 */
async function startRefresh(headers: Record<string, string>, now: Date, today: string, request: typeof fetch): Promise<DailyState> {
  const due = SPORTS_INTEL_REFRESH.hours.filter((hour) => now.getUTCHours() >= hour).length;
  if (due === 0) return "not-due";
  const url = workflowUrl(SPORTS_INTEL_REFRESH.workflow);
  const runs = await request(`${url}/runs?per_page=1&event=workflow_dispatch&created=${encodeURIComponent(`>=${today}`)}`, { headers, cache: "no-store" });
  if (!runs.ok) throw new Error(`GitHub answered ${runs.status} listing ${SPORTS_INTEL_REFRESH.workflow} runs.`);
  const { total_count: count } = (await runs.json()) as { total_count: number };
  if (count >= due) return "already-today";
  const dispatched = await request(`${url}/dispatches`, { method: "POST", headers, body: JSON.stringify({ ref: "main" }) });
  if (dispatched.status !== 204) throw new Error(`GitHub answered ${dispatched.status} starting ${SPORTS_INTEL_REFRESH.workflow}.`);
  return "started";
}

/** A form post from this site carries this site's origin; anything else was sent from elsewhere. */
export function isSameOrigin(headers: Headers) {
  const origin = headers.get("origin");
  const host = headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
