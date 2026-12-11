/**
 * Live scores for the Sports Intel page. The page is a snapshot built a few times a day; while an
 * admin has it open it asks here every 15 minutes for the games that have started and have no
 * result yet, as ESPN scoreboards: one per league and day (US Eastern, as ESPN files them), which
 * covers every game in it in one small read. This returns each game's state, ESPN's short status
 * ("FT", "AET", "67'", "Final/OT") and score, unchanged; the page settles its legs itself.
 *
 * Only ESPN's public scoreboard endpoint is read, the one the Sports Intel collectors use. Nothing
 * is stored.
 */

const SITE = "https://site.api.espn.com/apis/site/v2/sports";
const SPORTS = new Set(["soccer", "basketball", "hockey", "football", "baseball"]);
/** College scoreboards list only featured games unless asked for the whole division (as research/multi/us_games.py does). */
const GROUPS: Record<string, number> = { "mens-college-basketball": 50, "womens-college-basketball": 50, "college-football": 80 };
const LEAGUE = /^[a-z0-9][a-z0-9._-]{0,40}$/;
const DATE = /^\d{8}$/;
export const MAX_BOARDS = 30;
/** A day this far from today is refused: the page only asks about games of the last two days. */
const MAX_DAYS_AWAY = 4;
const TIMEOUT_MS = 8000;
const PARALLEL = 6;

export type BoardRequest = { sport: string; league: string; date: string };
export type ScoreEvent = { id: string; home: string; away: string; kickoff: string; state: string | null; detail: string | null; done: boolean; hs: number | null; as: number | null };
type Entry = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- ESPN's JSON, read defensively

const dayOf = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)));
export const boardKey = (b: BoardRequest) => `${b.sport}/${b.league}/${b.date}`;

/** The page's list of scoreboards, checked, without repeats; null if anything is wrong with it. */
export function parseScoresRequest(body: unknown, now = new Date()): BoardRequest[] | null {
  const boards = (body as { boards?: unknown } | null)?.boards;
  if (!Array.isArray(boards) || boards.length === 0 || boards.length > MAX_BOARDS) return null;
  const out = new Map<string, BoardRequest>();
  for (const raw of boards) {
    const b = (raw ?? {}) as Record<string, unknown>;
    if (typeof b.sport !== "string" || !SPORTS.has(b.sport) || typeof b.league !== "string" || !LEAGUE.test(b.league)) return null;
    if (typeof b.date !== "string" || !DATE.test(b.date) || Number.isNaN(dayOf(b.date))) return null;
    if (Math.abs(dayOf(b.date) - now.getTime()) > MAX_DAYS_AWAY * 86_400_000) return null;
    const board = { sport: b.sport, league: b.league, date: b.date };
    out.set(boardKey(board), board);
  }
  return [...out.values()];
}

const score = (value: unknown) => {
  const n = Number(value);
  return value !== undefined && value !== null && value !== "" && Number.isFinite(n) ? Math.trunc(n) : null;
};

/** Each game on one scoreboard: its teams, kickoff, state and score (null before it starts). */
export function eventsOf(board: Entry): ScoreEvent[] {
  const out: ScoreEvent[] = [];
  for (const event of board?.events ?? []) {
    const competition = event?.competitions?.[0];
    const side: Record<string, Entry> = {};
    for (const c of competition?.competitors ?? []) if (c?.homeAway) side[c.homeAway] = c;
    if (!event?.id || !side.home || !side.away) continue;
    const status = (competition?.status ?? event.status)?.type ?? {};
    const state = typeof status.state === "string" ? status.state : null;
    const started = state === "in" || state === "post";
    out.push({
      id: String(event.id), home: side.home.team?.displayName ?? "", away: side.away.team?.displayName ?? "",
      kickoff: typeof event.date === "string" ? event.date : "", state, detail: status.shortDetail ?? status.detail ?? null,
      done: status.completed === true,
      hs: started ? score(side.home.score) : null, as: started ? score(side.away.score) : null,
    });
  }
  return out;
}

export function scoreboardUrl(b: BoardRequest) {
  const group = GROUPS[b.league];
  return `${SITE}/${b.sport}/${encodeURIComponent(b.league)}/scoreboard?dates=${b.date}&limit=1000${group ? `&groups=${group}` : ""}`;
}

async function readOne(b: BoardRequest, request: typeof fetch): Promise<ScoreEvent[] | null> {
  try {
    const response = await request(scoreboardUrl(b), { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    return eventsOf(await response.json());
  } catch {
    return null;
  }
}

/** Reads every scoreboard, a few at a time. One ESPN does not answer comes back null, not as an error. */
export async function readScores(boards: BoardRequest[], request: typeof fetch = fetch) {
  const out: Record<string, ScoreEvent[] | null> = {};
  const queue = [...boards];
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
    for (let b = queue.shift(); b; b = queue.shift()) out[boardKey(b)] = await readOne(b, request);
  }));
  return { checkedAt: new Date().toISOString(), boards: out };
}
