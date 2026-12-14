# Project Tasks

## In Progress

- [ ] Second divisions for Sports Intel only (14 Dec, the owner's request): Serie B (ita.2), LaLiga 2 (esp.2), 2. Bundesliga (ger.2), Ligue 2 (fra.2) and EFL League One (eng.3). New column leagues.sports_intel_only (migration 0040, which also inserts the five with enabled = false and a 2026/27 season; a fresh database gets them from the seed, src/db/sports-intel-leagues.ts). The fixture sync and the Sports Intel service read enabled or sports_intel_only; everything public still reads enabled only. getTeamProfile takes sportsIntel (only the Sports Intel Teams tab passes true), so a club's public page never lists those games; the fixture vote and slip-candidate actions now require an enabled league. Turkish 1. Lig left out: ESPN has no games or table for it (tur.2 is empty). Tested: migration on a production-like database (countries first: all five with a season) and on a fresh one (migrate then seed); all 68 integration and 451 unit tests. After deploy: the daily job (04:00 UTC) syncs their fixtures, or run the ESPN fixture sync from the admin page; until then Top 3 shows their top three with no games and their clubs have no Teams page. Check the public site shows none of them (league list, search, a relegated club's page).
- [ ] Sports Intel Top 3 had no NBA or NFL (14 Dec, the owner's report). ESPN numbers each sport's teams on its own (NBA, NFL, NHL and MLB all use about 1–34) and team_provider_aliases keeps one club per (espn-web, id), so the lookup from an ESPN table row to a club could name another sport's club; the top three then matched no game in their league. clubsByEspnId now only takes clubs of that league, and finds a club whose id went to another sport by its name within the league. Also fixes those rows on the Leagues tab. Integration test added (an id held by a club outside the league). After deploying, check Top 3 lists NBA and NFL; if one is still missing, the league may be disabled or its clubs' names differ from ESPN's.

## Next

- [ ] Sports Intel Scores tab (13 Dec): /admin/sports-intel/matches (a day's games in up to 80
      leagues, from ESPN's scoreboards, shared 45 s with the live scores) and
      /admin/sports-intel/match (one game's ESPN summary reduced to events, stats, line-ups, box
      score, commentary, TV and the rest). Admin only, same origin, nothing stored. Deploy before
      Sports Intel's page with the tab is published, or the tab cannot read. A day is ~60 ESPN
      reads and ~215 KB before compression; watch invocations and ESPN refusals as above.
      Also /admin/sports-intel/news (ESPN's news feeds for up to 12 leagues, newest first) and,
      in /match, the league table, past meetings, assists, card reasons and substitution minutes.
- [ ] Sports Intel live scores every minute (13 Dec): the page now checks every minute while one
      of its games is in play (else every 15 minutes), so /admin/sports-intel/scores shares each
      ESPN scoreboard read for 45 seconds per server instance (open tabs fetch it once; a failed
      read is retried). Watch the function's invocations and ESPN's answers for a week: an ESPN
      429 or 403 would mean backing off.
- [x] Sports Intel Following (13 Dec, deployed with cbf1dfd): migration 0039 adds sports_intel_follows
      (slips the admin follows on the Sports Intel page, per admin, each leg kept whole,
      results written back as the page settles them; stopping stamps stopped_at) and
      /admin/sports-intel/follows (GET, POST follow, PATCH results, DELETE stop; admin only,
      writes same-origin only). Deploy this, with its migration, before Sports Intel's page
      that uses it is published, or its Following tab cannot read the follows.
- [ ] After pushing the ESPN month fix: run the nightly sync once (or wait for
      04:00 UTC) and confirm every league has fixtures past mid-September again,
      the Premier League's next round shows, and overdue matches settle. ESPN
      answers date ranges with a 400 since about 15 Sep 2026, so no fixture or
      result was imported after that; picks on those matches may need settling.
- [ ] Add an alert when a sync step fails every night: this one failed silently
      for eight weeks.
- [ ] Sports Intel Run now button: `SPORTS_INTEL_GITHUB_TOKEN` is set (the
      owner's gh login, by choice); it works once cd893e3 is deployed.
- [ ] Sports Intel live Evaluate: once this is deployed and a Sports Intel
      snapshot built after it is saved (Neon back about 6 Dec), build a slip on
      /admin/sports-intel, press Evaluate, and confirm the Live check card shows
      ESPN's time. The page calls POST /admin/sports-intel/live, which needs the
      new `connect-src 'self'` in the page's Content-Security-Policy.
- [ ] Sports Intel slip on every device: once deployed (migration 0038 adds
      sports_intel_slips) and a Sports Intel snapshot built after it is saved,
      pick a leg on the computer and confirm the phone shows it. The page calls
      GET/PUT /admin/sports-intel/slip (same origin, so the CSP allows it).
- [ ] The leaderboard integration test "carries the handle to link with" fails
      on a freshly seeded test database, with or without the slip change (4 Dec).
- [ ] Fix local `pnpm build`: the postgres container rejects the
      `leaguecred:leaguecred` login, so prerendering fails before any route is
      checked. Vercel builds are unaffected.
- [ ] Send one real reminder and confirm it arrives. `RESEND_FROM_EMAIL` is set
      and now live, but only a delivered message proves the sender domain is
      actually verified — an unverified one fails at Resend, not here.
- [ ] Remove the remaining `instant = false` opt-outs. Four of the public ones
      are done — /leagues, /specialists, /communities and /recaps prerender now.
      /fixtures and /teams/[team] are the ones left that a recruit actually
      lands on; the member-only routes (/slip, /network, /settings, /admin) earn
      least, since nobody reaches them without a session anyway.
- [ ] Decide how a leaderboard compares sports before enabling the NBA. Football
      has three outcomes and basketball has two, and NBA favourites win about
      two thirds of the time, so the same accuracy means a different thing in
      each. Per-league records are unaffected — that is the whole product — but
      the global leaderboard would rank an NBA specialist above a Premier League
      one for identical skill. Either scope the board by sport, or score against
      a baseline like always-pick-the-home-team.
- [ ] Enable the North American leagues when the above is settled. All four are
      seeded and sync correctly but ship disabled:
      `update leagues set enabled = true where slug in ('nfl','mlb','nhl','nba');`
      Only the NBA is seeded in production so far — `pnpm db:seed:us` adds the
      other three, and needs running against the production database, which this
      session was not permitted to write to.
      Timing is worth a thought: the NFL and MLB are in season now and pulled 14
      and 200 fixtures, while the NBA and NHL are in preseason and pulled 2 and
      28. Enabling the two live ones first gives a full board on day one.
      The copy is still football's throughout — "club", "kickoff", "football
      supporters" — which is the next real chunk of work if a second sport is
      going ahead.
- [ ] `pnpm test:integration` cannot be run twice locally without wiping the test
      database first. The tests insert fixed ids and nothing cleans up, so the
      second run dies on a duplicate username. CI never sees it, because its
      service container is new every time. Either give the suite a truncate step
      or make the ids unique per run.
- [ ] The local development database's migration bookkeeping has drifted: the
      preflight check refuses every `pnpm db:migrate`, reporting that 0032 was
      edited after it was applied. Nothing wrong with the repository — the test
      database migrates from scratch and so does CI — but it means schema
      changes have to be applied to the dev database by hand. `pnpm db:reset`
      would fix it and lose local data.
- [ ] Check any SUSPECT pair the admin Duplicate clubs panel reports (same
      report as `pnpm teams:dedupe`) and add an alias where the two really are
      one club. Boca Juniors beside Atlético Junior is the rule working, not a
      fault.
- [ ] Set the founding-season rank threshold in the admin panel. It ships at the
      standard 10, which nobody can reach for 10 gameweeks; 4 opens Follow after
      about a month. Raise it back once a cohort has cleared it.
- [ ] Rotate the Neon database password and update Vercel and .env.local

## Blocked


## Later

- [ ] Add the app to an iPhone home screen and check it there. CI now proves
      registration, precache and offline navigation in Chromium on every push,
      which leaves the two things Chromium cannot answer: how it looks launched
      standalone from an iOS home screen, and the update toast, which needs two
      deploys with a tab held open across them.
- [ ] Decide whether web push is worth it now the app installs. It would reach
      members on the lock reminder and settle paths that only email covers
      today, but it needs VAPID keys as real secrets, a table of subscriptions
      per device, and a sending path alongside `send-lock-reminders`. iOS only
      delivers it to an app added to the home screen, which is the piece that
      was missing until now.
- [ ] Additional launch leagues with current provider mappings
- [ ] Leagues outside football-data.org's free-tier list (Liga MX, MLS,
      Saudi Pro League, Argentina, and the rest not in FOOTBALL_DATA_ORG_
      COMPETITIONS) rely on ESPN alone. football-data-uk covers 12 of them
      but is deliberately unwired (it never added a match ESPN didn't
      already have). Decide whether ESPN-only is acceptable for those
      leagues or a real second source is worth adding for them specifically.
- [ ] Show the visit count in the admin funnel. Cloudflare Web Analytics now
      collects visits, but only in Cloudflare's own dashboard; the funnel in
      `src/data/distribution.ts` still hardcodes `visits: null`, so the UI keeps
      saying “Not tracked”. Filling it in means calling Cloudflare's GraphQL
      Analytics API, which needs an account API token held as a real secret —
      unlike the beacon token, which is public.
- [ ] Drop a switched-off feature's URL from sitemap.xml without a deploy.
      `src/app/sitemap.ts` now filters /challenges and /live-locks by their
      flags, but the route is prerendered at build, so the filter reflects the
      flags as they stood at deploy time. Toggling a flag afterwards leaves the
      old URL listed until the next build. Fixing it properly means making the
      sitemap dynamic, which puts its league, team and specialist queries on
      every crawl.
- [ ] A tested restore, not just Neon's retention. The product promise is that
      a Daily Lock record is permanent and cannot be rebuilt, which is load
      bearing enough to deserve a restore somebody has actually performed once.
- [ ] Move the production Neon credentials out of `.env.local`. Rotating the
      password (above) fixes the exposure; keeping ten `PROD_*` keys on a laptop
      recreates it. `vercel env pull` on demand, or a read-only role for the
      scratch scripts.
- [ ] A real Content-Security-Policy. The other four security headers now ship;
      a script-src does not, because the theme script in the root layout runs
      inline before first paint and a correct CSP needs a per-request nonce.
      Written without one it would either break the page or be loose enough to
      be theatre.
- [ ] Add the trigram indexes when the catalogue justifies them. Measured at
      20,000 synthetic clubs the GIN index takes global search from 9.1ms to
      1.4ms, but Postgres declines to use it at the current 504, so shipping it
      now would add an unused index and a `pg_trgm` extension for nothing.
- [ ] Silence the Node 20 deprecation warning on every CI run. The three
      actions in the workflow still target Node 20 and are being forced onto 24;
      it is a warning today and a broken pipeline whenever GitHub finishes the
      removal. Bumping them is a version bump nobody should guess at — check
      what each action's current major actually is.
- [ ] Decide whether expertise is scoped to clubs as well as leagues

## Completed

- [x] Sports Intel's Teams tab carries the club's news (14 Dec): `readTeam` now includes `news`, up to 8 stories from ESPN's league news feed narrowed to the club's ESPN id (`teamNewsUrl`, `readTeamNews`; shared 45 s like the other ESPN reads, empty if ESPN does not answer or the club has no ESPN id).
- [x] Sports Intel match details carry each side's last five (14 Dec): the match route's summary now includes `recent` (each side's last five from ESPN's lastFiveGames, from its own view: opponent, venue, score, result, competition) and `momentum` (hot or cold, `momentumOf`), and keeps only played meetings (a US season series also listed its games to come, shown as 0-0 on Matchday). Top 3 reads these on opening a game, so `readTopWeek` no longer reads last games or meetings for its details, only hot or cold for the list and the venue record.
- [x] Sports Intel's Top 3 games carry how both sides come in (14 Dec): each game from `readTopWeek` has both sides' table places, their last five finished games in any competition (ten read, so a longer run counts), hot or cold (`momentumOf`), their record at that venue in the league this season, goals a game, and the pair's last five meetings either way round. Three batched queries for the whole week, on the fixtures' team indexes.
- [x] Sports Intel's Top 3 tab (14 Dec): the leagues route also answers `{ top: true }` with each followed league's top three from ESPN's table (per conference or group) and their games in that league over the next seven days from LeagueCred's fixtures (`readTopWeek`); cups with no table are listed apart.
- [x] Sports Intel's Leagues and Teams tabs read LeagueCred (14 Dec): two admin POST routes, `/admin/sports-intel/leagues` (the followed competitions, or one league's tables, fixtures, leaders, news and clubs) and `/admin/sports-intel/team` (a club's profile, table place, season stats from its finished fixtures and its ESPN squad). The ESPN parsing sits in `sports-intel-leagues-parse.ts` so unit tests reach it without `server-only`; ESPN reads go through the shared 45-second cache. A Matchday side now carries ESPN's team id, so starred clubs' games can be found.
- [x] Added the NFL, MLB and NHL alongside the NBA, all from ESPN, all behind
      `enabled = false`. One seed and one registry line each; the sync pulled
      244 fixtures between them with no faults. `sportPath` on the registry is
      kept distinct from the league's own `sport` because ESPN files the NFL
      under "football", which is this product's word for what ESPN calls soccer
      — a test pins that apart. Team slugs are checked for collisions before
      insert, since `teams.slug` is unique across the whole catalogue.
- [x] Proved a second sport fits: the NBA is seeded from ESPN, synced, and
      rendering, behind `enabled = false`. Three things made it small — the
      settlement rule only asks whether the winner is the team that was picked,
      a matchweek is already the calendar week a game falls in rather than a
      competition round, and ESPN answers the same shape at
      `sports/basketball/nba` as at `sports/soccer/eng.1`. What it needed was a
      `sport` column on leagues and that path segment read from the registry
      instead of hardcoded.
- [x] Decided to leave the homepage as it is. It is the one public page without
      a prerendered shell, because its headline and button are personalised and
      so the page has to know who you are before it draws anything. Making it
      instant would mean either the headline visibly swapping for a member on
      every visit, or the same headline for everyone. Neither is worth it: the
      page works, and a greeting that flickers is worse than a page that takes a
      moment. Not an oversight — do not "fix" the `ƒ` next to `/` in the build
      output without reading this.
- [x] Moved the maintenance wall into `proxy.ts`, which runs before the cache on
      every request. It covers every route now, including /communities, /recaps,
      /live-locks and /teams/*, which the per-page gate never touched. Verified
      by switching it in the database with no deploy: nine routes answer 307 to
      /maintenance, prerendered pages included; /auth and /admin stay open so the
      wall can be lowered from the product; it comes down again within seconds.
- [x] Converted /leagues, /specialists, /communities and /recaps to prerendered
      shells. Routes that prerender went from 8 to 28 in one build, and most of
      that was not the pages: the site banner reads the settings row, and left
      outside a boundary in the layout that single uncached read was holding
      back the shell of every page on the site.
- [x] Stopped caching the site settings row. Caching it for an hour put the
      maintenance switch an hour behind, which is the wrong property for the
      control you reach for when the site is in trouble.
- [x] Migrated to Cache Components. The root layout no longer reads the session,
      so it prerenders; the header and the member docks stream in behind
      Suspense. Site settings, feature flags and the league nav are `use cache`
      with tags, and the admin actions call `updateTag`, so a toggle is live on
      the next request rather than whenever the hour lapses. Measured with
      statement logging on: a signed-out /leagues went from about four queries
      per request to one, and that one is the page's own directory read.
- [x] Shipped everything above to production and got CI green on it. First run
      failed on typecheck for a reason that would have bitten any clean clone;
      the fix is in `next typegen`, and the build moved to the jobs that have a
      database, because /sitemap.xml is prerendered and reads one.
- [x] Confirmed the crons run. Three entries and an hourly schedule are within
      Pro's limits, and the runtime logs show 24 consecutive hourly results runs
      plus the nightly and reminder runs, all 200. The worry came from the repo's
      own docs, which described a two-cron Hobby setup the project left behind.
- [x] Run the quality gates on push: a CI workflow with lint, typecheck, unit
      tests and build; the integration suite against a Postgres service
      container; and Playwright against a real build, including the browser
      coverage no container without the system libraries could run. New e2e
      specs cover sign-up, the `/admin` 404, and the offline path — the device
      check the PWA work left open. Their first CI run is what proves them.
- [x] Report the failures nobody was going to be told about: every server error
      Next.js catches, with the digest the browser shows, and every failed cron
      step, both on one greppable token, plus an optional `ALERT_EMAIL`.
- [x] Stop the open endpoints costing more than they need to: global search is
      rate limited and debounced, and the notification poll backs off when
      nothing is happening.
- [x] Make the site installable and survive a dropped connection: a full
      manifest with maskable icons and shortcuts, a service worker that caches
      shared assets but never a page, an /offline fallback, an install button in
      the footer with Safari's Share-sheet instructions, and a toast offering
      the new version when a deploy lands under an open app.
- [x] Give the leaderboards a page of their own — one table across every league
      and one per league — linked from the navigation, and mark the league page's
      own section tabs against the section actually on screen rather than always
      the first.

- [x] Filter the fixtures board by league and by day, in the browser, with a day
      left empty by a filter dropped rather than shown as a bare heading.

- [x] Point every internal profile link at the handle rather than the id, so no
      click inside the product pays for a redirect. The remaining id links are
      the admin panel's and the deliberate /u/<id> alias.

- [x] Give every member a handle, and let display names repeat again. The
      handle identifies and addresses a member — /specialists/<handle>, with
      ids permanently redirecting — while the display name goes back to being
      what someone is called. Backfilled from existing names; chosen at sign-up
      and changeable in settings.

- [x] Offer the slip wherever a match is shown — the global board, the fixtures
      board, a league's matchweek and a club's upcoming games — and have every
      lock and every addition land in the docks without a page change.

- [x] Dock the locks beside the slip on every page, with nothing on them that
      removes anything, and put a warning in front of every lock: the fixtures
      board could lock several calls in one press with no confirmation at all.

- [x] Make the live board usable at sixty locks: filter by league, member and
      matchday, vote a call up or down, follow the member, set a match aside on
      your slip, and see your own locked games — all from a card compact enough
      to scan. A slip is the shortlist, kept in a dock beside every page rather
      than on a route of its own; the lock is made from it there.

- [x] Read the duplicate-club report and merge from the admin panel, rather than
      only from `pnpm teams:dedupe` with a production database URL to hand. The
      evidence and the merge itself are shared with the job, so the two cannot
      come to different conclusions about what is one club.

- [x] Keep what a job run did. Every run — the hourly and nightly crons and the
      admin buttons alike — now stores its own counts on `api_sync_runs.details`
      and Diagnostics reads them back, so "what did that run see" is answerable
      afterwards instead of only while the panel that reported it is on screen.

- [x] Score the fixtures a retired provider recorded. Only ESPN syncs now, and
      both jobs matched a row by ESPN's own id alone, so a row written by
      football-data.org or football-data-uk was never updated: it stayed
      "scheduled" for ever, never settled, and showed nowhere, since a team page
      lists a past match only once it has finished. Both jobs now fall back to
      matching on the two clubs and the day.

- [x] Never lose a played match. A fixture arriving into a week that has already
      locked or taken picks is now recorded rather than dropped, and a played
      match in a week that is still open shows its result immediately instead of
      waiting for the whole week to finish. Süper Lig's Beşiktaş 6–2 Çorum FK on
      Monday 2026-08-31 was the case that surfaced both.

- [x] Group the admin page into tabs, and report what a result pull found —
      including when it found nothing, which is the usual answer between
      matchdays and read as a dead button.
- [x] Pull results on demand from the admin panel, for one league or all of
      them, with the outcome reported rather than left silent.
- [x] Pull match results hourly without re-syncing the schedule. `/api/jobs/results`
      reads the fixtures already waiting on a result, asks only the leagues that
      played and only for those days, updates scores in place, and settles the
      picks they decide. No inserts, no matchweeks, no logos, and no request at
      all on a quiet hour.

- [x] Put the Community Challenge and the global active-locks board behind
      admin feature flags. Both default to on, so nothing changes until an admin
      turns one off in the panel; off means the pages 404, every link into them
      disappears from the header, footer, mobile bar, league pages and member
      home, the server actions refuse writes, and the URLs leave the sitemap.

- [x] Say in the Cookie Notice and Privacy page that analytics now run, and
      what they store. Written from the visitorping tracker source rather than
      guessed: local storage, no cookies.
- [x] Settle the two-analytics question: keep both. visitorping is our own
      product, not a third-party vendor, so it does not duplicate the Cloudflare
      beacon so much as sit beside it. Both are now gated to production by one
      `isProduction` in `src/app/layout.tsx`, so neither counts our own building
      and reviewing as visitor traffic.
- [x] Add privacy-conscious visitor analytics with a production-only Cloudflare
      Web Analytics beacon
- [x] Add club identity, founding roles, referral attribution and activation, Community Challenges, public weekly recaps, post-lock invitation prompts, league density states, and admin distribution analytics
- [x] Design and implement the Tactical Hex Radar brand mark across icon.tsx, apple-icon.tsx, opengraph-image.tsx, web manifest, and site header/footer
- [x] Add live in-UI notification feedback for followed specialist locks,
      settled results, unread counts, and direct navigation
- [x] Add Weekly Lock timelines, dashboard activity, milestones, record sharing, global search, grouped notifications, and comparison UI
- [x] Add the notification inbox, season archive, matchweek calendar, activation checklist, mobile member navigation, share-card tools, and UI regression coverage
- [x] Add command navigation, dashboard customization, performance charts, richer comparisons, calendar exports, profile presentation controls, and responsive history tools
- [x] Add persisted profile customization, a contextual product tour, network activity feed, loading transitions, and automated accessibility coverage
- [x] Add avatar upload and cropping, anchored onboarding guidance, post-match reviews, and zoom/high-contrast accessibility regressions
- [x] Add account settings for profile, password, league, network, and notification controls
- [x] Add founding-season and provisional specialist discovery states
- [x] Add management views for upcoming fixtures, recent accounts, and provisional records
- [x] Add dedicated loading and recovery states for network and settings
- [x] Define the league-expertise exchange product model
- [x] Build the Next.js and shadcn foundation
- [x] Implement homepage, league discovery, and dynamic league routes
- [x] Implement responsive loading, not-found, and error states
- [x] Add accuracy and confidence-adjusted ranking tests
- [x] Design and migrate the PostgreSQL/Drizzle schema
- [x] Add Better Auth email/password authentication
- [x] Persist independent and followed participation modes
- [x] Enforce immutable Weekly Locks and irreversible specialist reveal
- [x] Replace prototype state with database queries and transactions
- [x] Add API-Football synchronization with frozen matchweek eligibility
- [x] Add idempotent settlement and an append-only correction ledger
- [x] Add isolated Dockerized PostgreSQL integration tests
- [x] Verify the two-user Prove-or-Follow flow in a real browser
- [x] Add current-season and career leaderboard views
- [x] Add an admin role, dashboard, and 404-guarded admin route
- [x] Add admin-controlled maintenance mode and site banner
- [x] Add database-backed feature flags for the leaderboard and team catalog
- [x] Add admin diagnostics for fixture sync runs and settlement corrections
- [x] Add public specialist profiles
- [x] Add personal weekly slip
- [x] Add password reset and email verification
- [x] Send every email through one shared transport and template system
- [x] Schedule fixture sync, settlement, and reminders via Vercel Cron
- [x] Add lock-reminder emails for an unmade Weekly Lock
- [x] Add notifications when a followed specialist locks
- [x] Add production hosting, managed PostgreSQL, and a verified sending domain
- [x] Merge the duplicate profile routes into /specialists
- [x] Apply database migrations during deployment
- [x] Trust the apex and www hosts as authentication origins
- [x] Lead the homepage with the exchange instead of the one-pick rule
- [x] Explain the exchange with named clubs across four countries
- [x] Give the hero one primary action and one credible accuracy range
- [x] Draw the hero pitch backdrop to real proportions, on grass
- [x] Replace the drawn hero pitch with a photograph of a real one
- [x] Drop the square button frame from around the round header avatar
- [x] Create a member from the admin panel and record their locks on matches already played
- [x] Filter the performance trend by every league a specialist has played, not only the recent few
- [x] Stop two providers filing the same match twice, and clear the duplicates already stored
- [x] Split the Liga Portugal week that had swallowed two others
- [x] Close a lock on its own kickoff, so a week stays callable after its first match
- [x] Choose a team for several days and lock them in one go
- [x] Add a board of every league's fixtures by day, with voting, discussion and locking
- [x] Answer 404 for a page that does not exist, instead of 200 with a not-found screen
- [x] Redirect the old /teams/<name>-<id> links to the canonical team slug
- [x] Keep members-only routes out of the sitemap and the index
- [x] Give the light theme a page tone, so white cards read as raised
- [x] Reach any team page from a Teams menu in the header
- [x] Load the header's clubs a league at a time instead of shipping the catalog
- [x] Stop continental competitions creating a second row for a club, and a bogus country with it
- [x] Add an audit trail for admin setting and flag changes
- [x] Reconcile the two branches' migrations so both reach production in order
- [x] Merge the clubs catalogued twice, on dev and production
- [x] Count each match once in the standings, and each gameweek as one matchweek
- [x] Resolve the last clubs catalogued twice under names that disagree
- [x] Match clubs numbered by founding order to their plain spelling
- [x] Make the rank threshold a setting, so a founding season can open at a lower bar
- [x] Refuse to run migrations that the database can no longer reach
- [x] Block disposable-email signups and surface shared-address abuse signals to admins
