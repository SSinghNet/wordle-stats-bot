# Contributing

This is a small bot for one friend group, but it runs in production on Render, so every
change goes through a pull request.

## Setup

1. Node 24 (see `engines` in `package.json`).
2. `npm ci`
3. `cp .env.example .env` and fill it in. `docs/setup.md` says where each value comes from.
   Use a test server and test channels if you can. The live bot posts and pings real people.
   Take `DATABASE_URL` from your own Supabase project or a branch database, never from the
   linked production project.
4. `npm test` runs every unit test. It needs no network, Discord or database.

`npm start` runs the bot locally. Never point a local run at the production database. A
local bot there ingests results and claims due roasts with `skip locked`, and a claimed roast
is used up. With a test `POST_CHANNEL_ID`, the real players never see it. With a copied
production `.env`, it goes to the real channel unreviewed. Don't run it against the
production Discord server while the Render bot is up either: both copies would answer every
`/leaderboard`.

## Workflow

1. **Open or pick an issue** for anything bigger than a typo, so the change has a reason on
   record. Use the Bug or Idea template.
2. **Branch from `main` in a worktree:**
   `git worktree add ../wordle-bot-worktrees/<type>-<short-name> -b <type>/<short-name> main`,
   e.g. `fix/groq-token-cap`. Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`,
   `perf`. Keep the main checkout on `main`. A new worktree has no `node_modules` or `.env`:
   run `npm ci` in it, and copy in your test `.env` (never the production one) before
   `npm start`.
3. **Commit** in [Conventional Commits](https://www.conventionalcommits.org/) style:
   `feat: compliment good games`. Say why in the body when it isn't obvious.
4. **Open a PR** with the template filled in, checklist included: copy
   `.github/pull_request_template.md` outside the repo (so it can't get committed), fill it
   in, and run `gh pr create --title "<title>" --body-file <file>`. Plain `gh pr create` in
   a terminal also prefills the template, but only if you choose to edit the body; skipping
   posts it unfilled. Don't use `--fill`: it writes the body from the commits and skips the
   template. Link the issue with `Closes #12`.
5. **CI must pass.** The `test` check runs `npm test` on Node 24.
6. **Squash-merge:** `gh pr merge --squash --delete-branch`. Render deploys `main`
   automatically after the merge.
7. **Apply migrations to production from `main`.** If the PR adds a migration, push it to
   production only after it merges: in the main checkout, after `git pull --ff-only`, run
   `supabase db push`. Never push to production from a feature branch: that changes the
   schema before review, and if the PR then changes or closes, production holds a migration
   that `main` doesn't. Only the main checkout is linked to production (the link lives in
   the ignored `supabase/.temp/`), so leave that link alone unless production itself moves
   to a new project. To try a branch's migration on your test database, run
   `supabase db push --db-url "<test DATABASE_URL>"` from the worktree.

   Render deploys as soon as CI passes on `main`, and the old instance keeps running until
   the new one is up, so two versions of the code overlap. Every migration has to work with
   both the code that is live and the code about to deploy, and a change that spans several
   PRs waits, before each next step, until the previous one is live: a migration pushed, or
   a code deploy finished with the old instance gone.
   - **Additive** (new table or column): ship the migration in its own PR, push it, then
     merge the code that uses it. A new `not null` column can take a default only if that
     default is right for every row, including rows the live code writes until the code that
     sets it is deployed. Otherwise start it nullable, ship the code that writes it (and
     handles `null` in older rows), backfill once that deploy is live, and add `not null` in
     a later migration.
   - **Removal:** (1) if the column is `not null` without a default, push a migration that
     drops the constraint or adds a default; (2) ship code that no longer uses the column or
     table; (3) once that deploy is live, drop it in a migration that also updates or drops
     whatever depends on it: policies, functions, views, triggers and foreign keys. Never `cascade`: it can silently drop RLS
     policies.
   - **Rename:** avoid it if you can. Otherwise write the plan in the issue first and follow
     this order, each step live before the next:
     1. Migration: add the new column, nullable, with the old one's unique keys, foreign
        keys, checks and indexes.
        If the old column is `not null` without a default, drop that constraint here.
     2. Code: write both columns, read the old one.
     3. Migration: backfill (`update ... where new_col is null`), so it is safe to repeat.
     4. Migration: switch RLS policies, functions, views and triggers to the new column.
     5. Code: read the new column and switch `on conflict` targets to it, still writing both.
     6. Code: stop writing the old column.
     7. Migration: drop the old column, as in **Removal**, and add `not null` to the new one
        if the old one had it.

     If the old column is a primary key or other tables reference it, the issue's plan also
     says when the key and the foreign keys move.
8. **Clean up:** remove the worktree (`git worktree remove <path>`), delete the local branch
   (`git branch -D <branch>`; squash merges need `-D`), then `git fetch --prune`,
   `git worktree prune`, and `git pull --ff-only` on `main`.

`main` is protected: no direct pushes, no force pushes, no deletion, and a PR needs a passing
`test` check and resolved conversations before it can merge. This applies to admins too.

## Code rules

The full list is in [`AGENTS.md`](AGENTS.md). The short version:

- **Pure logic, tested.** Parsing, dates, scheduling, stats, prompts and formatting live in
  pure modules with tests in `test/`. Discord, Groq and SQL stay at the edges.
- **Writes are safe to repeat.** Catch-up re-reads messages, and two instances overlap during
  a deploy. Use unique keys with `on conflict do nothing`, `for update skip locked`, and
  advisory locks.
- **All state lives in Supabase.** Render can restart the bot at any time.
- **Pings are opt-in.** Every message sets `allowedMentions`. A post pings only its player;
  `/leaderboard` pings nobody.
- **Schema changes are new migrations** (`supabase migration new <name>`), with RLS on every
  table. Push to production and run `supabase db advisors --linked` only in the main
  checkout after the merge (workflow step 7).
- **Secrets stay out of Git.** New env vars go in `.env.example`, `src/config.js`,
  `render.yaml` and `docs/setup.md`.
- **Dependencies are pinned exactly**, with `package-lock.json` committed. Prefer releases at
  least two weeks old.
- **Every player in a summary is matched.** Plain display names are never dropped and never
  matched against anyone's current name. They resolve by user ID from dated "is playing"
  sightings (`name_sightings`), with a `name:` placeholder as the fallback.
- **The repo is public.** Test fixtures use made-up names and IDs, never real players.
- **Docs stay in step.** A behavior change updates `docs/plan.md`.

## Changing the posts

- **Voice and rules** live in `src/roast.js` (`LEVELS`, `PERSONAS`, `BASE_RULES`). Before
  changing them, generate samples for every level and share them in the PR. Keep the hard
  limits: no looks, identity, self-harm, slurs, or invented facts about someone's real life.
- **Sentiment bands** in `src/stats.js` (`DAILY_STEPS`, `CAREER_STEPS`) are fit to the
  group's real games. If you change how raw sentiment is scored, refit them from real data
  and put the new share of games at each level in the PR.
