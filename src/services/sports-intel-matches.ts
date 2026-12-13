/**
 * The Sports Intel page's Scores tab: every game of a day in the leagues the page knows, and the
 * details of one game when an admin opens it. Both come from ESPN's public endpoints, the ones the
 * Sports Intel collectors and the live scores already read, and nothing is stored.
 *
 * A day is one scoreboard per league (shared for 45 seconds with the live scores, so open tabs and
 * the two features fetch each once). A game is its ESPN summary: key events, commentary, team
 * statistics, line-ups, box score, leaders, injuries, form, head to head, officials and TV. Each is
 * reduced here to what the page shows, so the page receives a few kilobytes, not ESPN's hundreds.
 */
import { type Entry, type ScoresCache, readSharedJson } from "@/services/sports-intel-scores";

const SITE = "https://site.api.espn.com/apis/site/v2/sports";
/** Football summaries come from ESPN's web host, as the soccer collector reads them. */
const SUMMARY_HOST: Record<string, string> = { soccer: "https://site.web.api.espn.com/apis/site/v2/sports" };
const SPORTS = new Set(["soccer", "basketball", "hockey", "football", "baseball"]);
/** College scoreboards list only featured games unless asked for the whole division. */
const GROUPS: Record<string, number> = { "mens-college-basketball": 50, "womens-college-basketball": 50, "college-football": 80 };
const LEAGUE = /^[a-z0-9][a-z0-9._-]{0,40}$/;
const DATE = /^\d{8}$/;
const ID = /^\d{1,12}$/;
export const MAX_LEAGUES = 80;
/** The date picker reaches this far either side of today. */
export const MAX_DAYS = 60;
const PARALLEL = 8;

export type League = { sport: string; league: string };
export type Side = { name: string; short: string; logo: string | null; score: number | null; record: string | null; winner: boolean };
export type Mark = { side: "home" | "away"; clock: string; who: string; kind: "goal" | "pen" | "og" | "red" };
export type Match = {
  id: string; sport: string; league: string; kickoff: string; state: string | null; detail: string | null; done: boolean;
  home: Side; away: Side; tv: string[]; venue: string | null; note: string | null; marks: Mark[]; link: string | null;
};

const dayOf = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)));
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const num = (value: unknown) => {
  const n = Number(value);
  return value !== undefined && value !== null && value !== "" && Number.isFinite(n) ? n : null;
};
const unique = (list: Array<string | null>) => [...new Set(list.filter((x): x is string => !!x))];

/** The page's day: a date (YYYYMMDD, within 60 days of today) and the leagues to read; null if anything is wrong. */
export function parseDayRequest(body: unknown, now = new Date()): { date: string; leagues: League[] } | null {
  const { date, leagues } = (body ?? {}) as { date?: unknown; leagues?: unknown };
  if (typeof date !== "string" || !DATE.test(date) || Number.isNaN(dayOf(date))) return null;
  if (Math.abs(dayOf(date) - now.getTime()) > (MAX_DAYS + 1) * 86_400_000) return null;
  if (!Array.isArray(leagues) || leagues.length === 0 || leagues.length > MAX_LEAGUES) return null;
  const out = new Map<string, League>();
  for (const raw of leagues) {
    const { sport, league } = (raw ?? {}) as Record<string, unknown>;
    if (typeof sport !== "string" || !SPORTS.has(sport) || typeof league !== "string" || !LEAGUE.test(league)) return null;
    out.set(`${sport}/${league}`, { sport, league });
  }
  return { date, leagues: [...out.values()] };
}

/** One game to open: its sport, league and ESPN id; null if anything is wrong. */
export function parseMatchRequest(body: unknown): { sport: string; league: string; id: string } | null {
  const { sport, league, id } = (body ?? {}) as Record<string, unknown>;
  if (typeof sport !== "string" || !SPORTS.has(sport) || typeof league !== "string" || !LEAGUE.test(league)) return null;
  if (typeof id !== "string" || !ID.test(id)) return null;
  return { sport, league, id };
}

export const dayUrl = (b: League, date: string) => {
  const group = GROUPS[b.league];
  return `${SITE}/${b.sport}/${encodeURIComponent(b.league)}/scoreboard?dates=${date}&limit=1000${group ? `&groups=${group}` : ""}`;
};
export const summaryUrl = (sport: string, league: string, id: string) => `${SUMMARY_HOST[sport] ?? SITE}/${sport}/${encodeURIComponent(league)}/summary?event=${id}`;

const logoOf = (team: Entry) => text(team?.logo) ?? text(team?.logos?.[0]?.href);
const espnLink = (links: Entry) => {
  const list: Entry[] = Array.isArray(links) ? links : [];
  return text((list.find((l) => Array.isArray(l?.rel) && (l.rel.includes("summary") || l.rel.includes("gamecast"))) ?? list[0])?.href);
};

function sideOf(c: Entry, started: boolean): Side {
  const team = c?.team ?? {};
  return {
    name: text(team.displayName) ?? text(team.name) ?? "", short: text(team.shortDisplayName) ?? text(team.abbreviation) ?? text(team.displayName) ?? "",
    logo: logoOf(team), score: started ? num(typeof c?.score === "object" ? c.score?.value ?? c.score?.displayValue : c?.score) : null,
    record: text(c?.records?.[0]?.summary) ?? text(c?.record?.[0]?.displayValue) ?? text(c?.form), winner: c?.winner === true,
  };
}

/** Every game on one scoreboard, for the day view. */
export function matchesOf(board: Entry, sport: string, league: string): Match[] {
  const out: Match[] = [];
  for (const event of board?.events ?? []) {
    const c = event?.competitions?.[0];
    const by: Record<string, Entry> = {};
    for (const x of c?.competitors ?? []) if (x?.homeAway) by[x.homeAway] = x;
    if (!event?.id || !by.home || !by.away) continue;
    const status = (c?.status ?? event.status)?.type ?? {};
    const state = text(status.state);
    const started = state === "in" || state === "post";
    const homeId = String(by.home.team?.id ?? by.home.id ?? "");
    const marks: Mark[] = [];
    for (const d of c?.details ?? []) {
      const red = d?.redCard === true;
      if (!(d?.scoringPlay === true || red) || d?.shootout === true) continue;
      const who = text(d?.athletesInvolved?.[0]?.shortName) ?? text(d?.athletesInvolved?.[0]?.displayName) ?? "";
      marks.push({ side: String(d?.team?.id ?? "") === homeId ? "home" : "away", clock: text(d?.clock?.displayValue) ?? "", who, kind: red ? "red" : d?.ownGoal ? "og" : d?.penaltyKick ? "pen" : "goal" });
    }
    out.push({
      id: String(event.id), sport, league, kickoff: text(event.date) ?? "", state, detail: text(status.shortDetail) ?? text(status.detail), done: status.completed === true,
      home: sideOf(by.home, started), away: sideOf(by.away, started),
      tv: unique([...(c?.broadcasts ?? []).flatMap((b: Entry) => (Array.isArray(b?.names) ? b.names : [])), ...(c?.geoBroadcasts ?? []).map((b: Entry) => text(b?.media?.shortName))]),
      venue: [text(c?.venue?.fullName), text(c?.venue?.address?.city)].filter(Boolean).join(", ") || null,
      note: text(c?.notes?.[0]?.headline) ?? text(c?.altGameNote), marks, link: espnLink(event.links),
    });
  }
  return out;
}

/** Every league's games on the day, a few scoreboards at a time; a league ESPN did not answer comes back null. */
export async function readDay(date: string, leagues: League[], request: typeof fetch = fetch, cache?: ScoresCache, now = Date.now()) {
  const out: Record<string, Match[] | null> = {};
  const queue = [...leagues];
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
    for (let b = queue.shift(); b; b = queue.shift()) {
      const json = await readSharedJson(dayUrl(b, date), request, cache, now);
      out[`${b.sport}/${b.league}`] = json === null ? null : matchesOf(json, b.sport, b.league);
    }
  }));
  return { checkedAt: new Date(now).toISOString(), date, leagues: out };
}

export type Row = { label: string; home: string; away: string };
export type Moment = { clock: string; side: "home" | "away" | null; kind: string; text: string; score?: string };
export type Player = { name: string; jersey: string | null; pos: string | null; off: boolean; on: boolean };
export type Box = { labels: string[]; rows: Array<{ name: string; starter: boolean; stats: string[] }> };
export type MatchDetail = {
  match: Match; periods: { home: string[]; away: string[] } | null;
  info: Array<[string, string]>; tv: Array<{ name: string; kind: string | null }>;
  moments: Moment[]; stats: Row[]; commentary: Array<{ clock: string; text: string; score?: string }>;
  lineups: { home: { formation: string | null; starters: Player[]; subs: Player[] }; away: { formation: string | null; starters: Player[]; subs: Player[] } } | null;
  box: { home: Box; away: Box } | null; leaders: { home: Array<[string, string, string]>; away: Array<[string, string, string]> } | null;
  injuries: { home: Array<[string, string]>; away: Array<[string, string]> } | null;
  form: { home: string[]; away: string[] } | null; h2h: string | null; winChance: number | null;
  line: string | null; news: Array<{ headline: string; link: string | null }>; link: string | null;
};

const MOMENT_KINDS: Array<[RegExp, string]> = [[/own-goal|own goal/, "og"], [/penalty---missed|missed/, "miss"], [/penalty/, "pen"], [/goal/, "goal"], [/red-card|second-yellow/, "red"], [/yellow-card/, "yellow"], [/substitution/, "sub"]];
/** ESPN gives some football shares as fractions ("0.3" for "On Target %"): shown as whole percentages. */
const percent = (label: string, value: string) => (/%$/.test(label) && /^0?\.\d+$/.test(value) ? `${Math.round(Number(value) * 100)}` : value);
const MAX_COMMENTARY = 150;
const MAX_PLAYS = 60;

/** One game's ESPN summary, reduced to what the page shows. */
export function detailOf(summary: Entry, sport: string, league: string, id: string): MatchDetail {
  const c = summary?.header?.competitions?.[0] ?? {};
  const board = { events: [{ id, date: c.date, competitions: [{ ...c, venue: summary?.gameInfo?.venue, broadcasts: [], geoBroadcasts: [] }], links: summary?.header?.links }] };
  const match = matchesOf(board, sport, league)[0] ?? ({ id, sport, league, kickoff: "", state: null, detail: null, done: false, home: sideOf({}, false), away: sideOf({}, false), tv: [], venue: null, note: null, marks: [], link: null } as Match);
  const by: Record<string, Entry> = {};
  for (const x of c.competitors ?? []) if (x?.homeAway) by[x.homeAway] = x;
  const homeId = String(by.home?.team?.id ?? by.home?.id ?? "");
  const sideOfTeam = (teamId: unknown): "home" | "away" | null => (teamId === undefined || teamId === null || teamId === "" ? null : String(teamId) === homeId ? "home" : "away");
  const periods = by.home?.linescores && by.away?.linescores
    ? { home: by.home.linescores.map((l: Entry) => String(l?.displayValue ?? l?.value ?? "")), away: by.away.linescores.map((l: Entry) => String(l?.displayValue ?? l?.value ?? "")) } : null;

  const gi = summary?.gameInfo ?? {};
  const info: Array<[string, string]> = [];
  const venue = [text(gi.venue?.fullName), text(gi.venue?.address?.city), text(gi.venue?.address?.state) ?? text(gi.venue?.address?.country)].filter(Boolean).join(", ");
  if (venue) info.push(["Venue", venue]);
  if (num(gi.attendance)) info.push(["Attendance", Number(gi.attendance).toLocaleString("en-US")]);
  const officials = (gi.officials ?? []).map((o: Entry) => [text(o?.displayName) ?? text(o?.fullName), text(o?.position?.displayName)]).filter((o: Array<string | null>) => o[0]);
  if (officials.length) info.push(["Officials", officials.map((o: Array<string | null>) => (o[1] ? `${o[0]} (${o[1]})` : o[0])).join(", ")]);
  const note = text(c.notes?.[0]?.headline) ?? text(summary?.header?.gameNote);
  if (note) info.push(["Note", note]);

  const tv = new Map<string, string | null>();
  for (const b of summary?.broadcasts ?? []) {
    const name = text(b?.media?.shortName) ?? text(b?.media?.name) ?? text(b?.station);
    if (name && !tv.has(name)) tv.set(name, text(b?.type?.shortName));
  }

  const moments: Moment[] = [];
  if (sport === "soccer") {
    for (const k of summary?.keyEvents ?? []) {
      const type = String(k?.type?.type ?? "");
      const kind = k?.ownGoal ? "og" : MOMENT_KINDS.find(([re]) => re.test(type))?.[1];
      if (!kind) continue;
      const names = (k?.participants ?? []).map((p: Entry) => text(p?.athlete?.displayName)).filter(Boolean);
      const line = kind === "sub" && names.length >= 2 ? `${names[0]} on for ${names[1]}` : names.join(", ") || text(k?.shortText) || text(k?.text) || "";
      moments.push({ clock: text(k?.clock?.displayValue) ?? "", side: sideOfTeam(k?.team?.id), kind, text: line });
    }
  } else if (sport !== "basketball") {
    for (const p of (summary?.plays ?? summary?.scoringPlays ?? []).filter((p: Entry) => p?.scoringPlay === true)) {
      moments.push({ clock: [text(p?.period?.displayValue), text(p?.clock?.displayValue)].filter(Boolean).join(" "), side: sideOfTeam(p?.team?.id), kind: "score", text: text(p?.text) ?? "", score: num(p?.awayScore) !== null ? `${p.awayScore}-${p.homeScore}` : undefined });
    }
  }

  const stats: Row[] = [];
  const teams: Entry[] = summary?.boxscore?.teams ?? [];
  const home = teams.find((t) => t?.homeAway === "home") ?? teams.find((t) => String(t?.team?.id) === homeId);
  const away = teams.find((t) => t !== home);
  if (home && away) {
    const theirs = new Map<string, string>((away.statistics ?? []).map((s: Entry) => [String(s?.name ?? s?.label), String(s?.displayValue ?? "")]));
    for (const s of home.statistics ?? []) {
      const key = String(s?.name ?? s?.label);
      if (!theirs.has(key)) continue;
      const label = text(s?.label) ?? text(s?.abbreviation) ?? key;
      stats.push({ label, home: percent(label, String(s?.displayValue ?? "")), away: percent(label, theirs.get(key)!) });
    }
  }

  const commentary: MatchDetail["commentary"] = [];
  if (Array.isArray(summary?.commentary)) {
    for (const x of [...summary.commentary].reverse().slice(0, MAX_COMMENTARY)) {
      const t = text(x?.text);
      if (t) commentary.push({ clock: text(x?.time?.displayValue) ?? "", text: t });
    }
  } else if (Array.isArray(summary?.plays)) {
    for (const p of [...summary.plays].reverse().slice(0, MAX_PLAYS)) {
      const t = text(p?.text);
      if (t) commentary.push({ clock: [text(p?.period?.displayValue), text(p?.clock?.displayValue)].filter(Boolean).join(" "), text: t, score: num(p?.awayScore) !== null ? `${p.awayScore}-${p.homeScore}` : undefined });
    }
  }

  let lineups: MatchDetail["lineups"] = null;
  const rosters: Entry[] = summary?.rosters ?? [];
  if (sport === "soccer" && rosters.length === 2 && rosters.some((r) => (r?.roster ?? []).length)) {
    const pick = (r: Entry) => {
      const roster: Entry[] = r?.roster ?? [];
      const player = (p: Entry): Player => ({ name: text(p?.athlete?.displayName) ?? "", jersey: text(p?.jersey), pos: text(p?.position?.abbreviation), off: p?.subbedOut === true, on: p?.subbedIn === true });
      return { formation: text(r?.formation), starters: roster.filter((p) => p?.starter === true).map(player), subs: roster.filter((p) => p?.starter !== true).map(player) };
    };
    const h = rosters.find((r) => r?.homeAway === "home") ?? rosters[0];
    const a = rosters.find((r) => r !== h);
    lineups = { home: pick(h), away: pick(a) };
  }

  let box: MatchDetail["box"] = null;
  const players: Entry[] = summary?.boxscore?.players ?? [];
  if (sport !== "soccer" && players.length === 2) {
    const read = (team: Entry): Box => {
      const group = team?.statistics?.[0] ?? {};
      const labels: string[] = (group.labels ?? group.names ?? []).slice(0, 10).map(String);
      const rows = (group.athletes ?? []).filter((a: Entry) => !a?.didNotPlay).map((a: Entry) => ({ name: text(a?.athlete?.shortName) ?? text(a?.athlete?.displayName) ?? "", starter: a?.starter === true, stats: (a?.stats ?? []).slice(0, 10).map(String) }));
      return { labels, rows };
    };
    const h = players.find((p) => String(p?.team?.id) === homeId) ?? players[1];
    const a = players.find((p) => p !== h);
    box = { home: read(h), away: read(a) };
  }

  const leadersOf = (teamId: string) => {
    const team = (summary?.leaders ?? []).find((l: Entry) => String(l?.team?.id) === teamId);
    return (team?.leaders ?? []).slice(0, 4).map((cat: Entry) => [text(cat?.displayName) ?? "", text(cat?.leaders?.[0]?.athlete?.displayName) ?? "", text(cat?.leaders?.[0]?.displayValue) ?? ""] as [string, string, string]).filter((x: string[]) => x[1]);
  };
  const awayId = String(by.away?.team?.id ?? "");
  const leaders = sport !== "soccer" && (summary?.leaders ?? []).length ? { home: leadersOf(homeId), away: leadersOf(awayId) } : null;

  const injuriesOf = (teamId: string) => ((summary?.injuries ?? []).find((t: Entry) => String(t?.team?.id) === teamId)?.injuries ?? [])
    .slice(0, 15).map((i: Entry) => [text(i?.athlete?.displayName) ?? "", text(i?.status) ?? text(i?.type?.description) ?? ""] as [string, string]).filter((x: string[]) => x[0]);
  const injuries = (summary?.injuries ?? []).length ? { home: injuriesOf(homeId), away: injuriesOf(awayId) } : null;

  const formOf = (teamId: string) => ((summary?.lastFiveGames ?? []).find((t: Entry) => String(t?.team?.id) === teamId)?.events ?? [])
    .map((e: Entry) => text(e?.gameResult)).filter(Boolean) as string[];
  const form = (summary?.lastFiveGames ?? []).length ? { home: formOf(homeId), away: formOf(awayId) } : null;

  const wp = (summary?.winprobability ?? []).at?.(-1);
  const pick = summary?.pickcenter?.[0];
  const line = pick ? [text(pick?.details), num(pick?.overUnder) !== null ? `total ${pick.overUnder}` : null, text(pick?.provider?.name)].filter(Boolean).join(" · ") || null : null;

  return {
    match: { ...match, tv: [...tv.keys()] }, periods, info, tv: [...tv].map(([name, kind]) => ({ name, kind })), moments, stats, commentary, lineups, box, leaders, injuries, form,
    h2h: text(summary?.seasonseries?.[0]?.summary), winChance: num(wp?.homeWinPercentage), line,
    news: (summary?.news?.articles ?? []).slice(0, 3).map((a: Entry) => ({ headline: text(a?.headline) ?? "", link: text(a?.links?.web?.href) })).filter((a: { headline: string }) => a.headline),
    link: match.link,
  };
}

/** One game's details; null if ESPN did not answer. */
export async function readMatch(sport: string, league: string, id: string, request: typeof fetch = fetch, cache?: ScoresCache, now = Date.now()) {
  const json = await readSharedJson(summaryUrl(sport, league, id), request, cache, now);
  return json === null ? null : detailOf(json, sport, league, id);
}
