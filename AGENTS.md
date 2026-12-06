# AGENTS.md

Guidance for coding agents working in this repo.

## What this is

A Discord bot for one friend group. It reads the Wordle app's daily summary, stores scores in
Supabase Postgres, and posts Groq-written roasts or compliments at random times, depending on
how each player did. It runs as one always-on Node process on a free Render web service. Design: `docs/plan.md`. Setup: `docs/setup.md`.

## Commands

```bash
npm ci              # install (lockfile is committed; keep versions pinned exactly)
npm test            # node:test, no network or database needed
npm start           # run the bot (reads .env; never the production DATABASE_URL)
npm run register    # register /leaderboard in GUILD_ID
supabase db push    # apply migrations; main checkout, after the PR merges
supabase db advisors --linked
```

Node 24 (`engines` in `package.json`, matches Render's default). ES modules only.

## Layout

| Path | Role |
| --- | --- |
| `src/index.js` | Entry point: health server, Discord client, event wiring, shutdown |
| `src/config.js` | Env var loading and validation |
| `src/parser.js` | Pure: Wordle summary → results (mentions and plain names) |
| `src/names.js` | Pure: matching plain names to players |
| `src/dates.js` | Pure: timezone-aware dates, leaderboard periods |
| `src/schedule.js` | Pure: random roast times |
| `src/stats.js` | Pure: stats for daily and general roasts |
| `src/roast.js` | Pure: prompts, sanitizing, the Discord message |
| `src/leaderboard.js` | Pure: `/leaderboard` text |
| `src/db.js` | Every SQL query |
| `src/ingest.js` | Message handling and startup catch-up |
| `src/scheduler.js` | The every-minute roast loop |
| `src/groq.js` | Groq client |
| `src/commands/` | Slash commands |
| `supabase/migrations/` | Schema; one file per change |
| `test/` | Unit tests for the pure modules |

## Rules

- **Every change goes through a PR.** `main` is protected (no direct or force pushes, CI
  `test` must pass). Branch, commit in Conventional Commits style, `gh pr create`, then
  squash-merge. Use GitHub issues for follow-ups and known gaps. See `CONTRIBUTING.md`.
- **Work in a git worktree.** Do every change, including fixes to an open PR, in its own
  worktree (`git worktree add ../wordle-bot-worktrees/<branch> -b <branch> main`). The
  main checkout stays on `main`. After the PR merges, clean up: `git worktree remove` its
  worktree, delete the local branch (`git branch -D` after a squash merge, once `gh pr view`
  shows MERGED), `git fetch --prune`, `git worktree prune`, and fast-forward `main`.
- **Keep logic pure and tested.** Parsing, dates, scheduling, stats and formatting live in
  pure modules with tests in `test/`. Discord, Groq and SQL calls stay at the edges.
- **Every write must be safe to repeat.** Catch-up re-reads messages and two instances can
  overlap during a Render deploy. Use unique keys with `on conflict do nothing`,
  `for update skip locked` for claiming roasts, and advisory locks for planning.
- **Local runs never touch production data.** A local bot on the production `DATABASE_URL`
  claims and uses up real roasts. Use a separate Supabase project or a branch database.
- **All state lives in Supabase.** Render's free instances restart at any time and lose local
  files. Never keep anything that matters in memory or on disk.
- **Pings are opt-in per message.** Every message the bot sends sets `allowedMentions`. A roast
  may ping only its own player; `/leaderboard` pings nobody. Model output is sanitized before
  posting.
- **Posts can be about anything, within limits.** The Wordle result sets the tone and the
  level, but compliments and roasts don't have to mention Wordle. Keep the prompt's hard limits:
  no looks or anything physical, no identity (race, ethnicity, nationality, gender, sexuality,
  religion, disability), no self-harm, no slurs, and no made-up facts about someone's real
  life. The sentiment bands in `src/stats.js` (`DAILY_STEPS`, `CAREER_STEPS`) are fit to the
  group's real games; refit them from real data if the scoring changes.
- **Schema changes go in a new migration** in `supabase/migrations/` (`supabase migration new
  <name>`), never by editing an applied one. Keep RLS enabled on every `public` table. Push to
  production (`supabase db push`) only in the main checkout, on an up-to-date `main` after the
  PR merges, and run `supabase db advisors --linked` after. Never relink that checkout, unless
  production itself moves to a new project. Test a branch's migration with `supabase db push
  --db-url "<test URL>"` from the worktree. Render deploys as soon as CI passes on `main`, and
  old and new instances overlap during a deploy, so the schema leads the code and each step
  waits for the previous one to be live. An additive migration ships in its own PR and is
  pushed before the code that uses it merges (a new `not null` column takes a default only if
  it is right for every row; otherwise it starts nullable, then gets backfilled and `not null`
  in a later migration). Removals go: relax `not null` if it has no default, then code, then a
  drop that also updates whatever depends on the column, once that deploy is live (never
  `cascade`). Avoid renames; if one is needed, plan it in the issue, relax the old column's
  `not null` first if it has no default, and keep writing both columns until reads have moved
  to the new one after the backfill. Details: `CONTRIBUTING.md`, step 7.
- **Secrets stay out of Git.** `.env` is ignored. New env vars go in `.env.example`,
  `src/config.js`, `render.yaml` (as `sync: false` for secrets) and `docs/setup.md`.
- **Pin dependencies exactly** and commit `package-lock.json`. Prefer releases at least two
  weeks old.
- **Keep docs in step.** A behavior change updates `docs/plan.md` (and the linked build plan).
- **Every player in a summary is matched.** The Wordle app lists some players as plain
  display names instead of mentions. Never drop them, and never match them against anyone's
  current name (names get reused). Resolve them by user ID from dated "is playing"
  sightings (`name_sightings`), and fall back to a `name:` placeholder. Test fixtures use made-up names,
  because the repo is public.

## Agent skills

Project skills live in `.claude/skills/`: `discord-bot-architect`, `supabase`,
`supabase-postgres-best-practices`, and Render's `render-*` skills. Use them for those areas.
