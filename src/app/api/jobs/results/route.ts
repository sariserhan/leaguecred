import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { runJobSteps } from "@/lib/job-steps";
import { completeJobRun } from "@/services/job-run";
import { hasHourlyWork, synchronizeMatchResults } from "@/services/result-sync";
import { startSportsIntelDay } from "@/services/sports-intel-dashboard";
import { settlePendingPicks } from "@/services/settlement";

export const maxDuration = 300;

// Not LeagueCred's own work: starts the private Sports Intel project's daily
// runs and its five midday refreshes on time, since GitHub's schedule for them
// fires hours late. Three GitHub requests an hour, one more on the hour a run starts.
const dispatch = ["sportsIntel", () => startSportsIntelDay()] as const;

/**
 * The hourly pair: pull scores for matches already scheduled, then settle the
 * picks those scores decide. Settlement reads what the sync just wrote, so the
 * two are chained here rather than left to two crons and a hopeful gap.
 *
 * Deliberately not the nightly chain. This one never builds the schedule and
 * never touches logos or catalogue health: it costs one provider request per
 * league that actually played, and nothing at all on a quiet hour.
 */
const steps = [
  ["results", () => synchronizeMatchResults()],
  ["settlement", () => settlePendingPicks()],
  dispatch,
] as const;

async function runResults(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Reports the run before answering: a non-2xx marks it failed in the Vercel
  // cron log, and a failed step also reaches ALERT_EMAIL when one is set.
  // Keep manual runs and retries intact. On probe failure run all steps so
  // the ordinary failure reporting and independent Sports Intel dispatch survive.
  const quiet = request.method === "GET" && !(await hasHourlyWork().catch(() => true));
  const outcome = await runJobSteps(quiet ? [dispatch] : steps);
  if (quiet) {
    outcome.results.results = { skipped: "Nothing due" };
    outcome.results.settlement = { candidates: 0, settled: 0 };
  }
  return completeJobRun("results", outcome);
}

export const GET = runResults;
export const POST = runResults;
