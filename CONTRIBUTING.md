# Contributing

This is a small bot for one friend group, but it runs in production on Render, so every
change goes through a pull request.

## Setup

1. Node 24 (see `engines` in `package.json`).
2. `npm ci`
3. `cp .env.example .env` and fill it in. `docs/setup.md` says where each value comes from.
   Use a test server and test channels if you can. The live bot posts and pings real people.
4. `npm test` runs every unit test. It needs no network, Discord or database.

`npm start` runs the bot locally. Don't run it against the production server while the
Render bot is up: both copies would answer every `/leaderboard`.

## Workflow

1. **Open or pick an issue** for anything bigger than a typo, so the change has a reason on
   record. Use the Bug or Idea template.
2. **Branch from `main` in a worktree:**
   `git worktree add ../wordle-bot-worktrees/<type>-<short-name> -b <type>/<short-name> main`,
   e.g. `fix/groq-token-cap`. Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`,
   `perf`. Keep the main checkout on `main`.
3. **Commit** in [Conventional Commits](https://www.conventionalcommits.org/) style:
   `feat: compliment good games`. Say why in the body when it isn't obvious.
4. **Open a PR:** `gh pr create --fill`, then fill in the template. Link the issue with
   `Closes #12`.
5. **CI must pass.** The `test` check runs `npm test` on Node 24.
6. **Squash-merge:** `gh pr merge --squash --delete-branch`. Render deploys `main`
   automatically after the merge.
7. **Clean up:** remove the worktree (`git worktree remove <path>`), delete the local branch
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
  table. Run `supabase db advisors --linked` after `supabase db push`.
- **Secrets stay out of Git.** New env vars go in `.env.example`, `src/config.js`,
  `render.yaml` and `docs/setup.md`.
- **Dependencies are pinned exactly**, with `package-lock.json` committed. Prefer releases at
  least two weeks old.
- **The repo is public.** Test fixtures use made-up names and IDs, never real players.
- **Docs stay in step.** A behavior change updates `docs/plan.md`.

## Changing the posts

- **Voice and rules** live in `src/roast.js` (`LEVELS`, `PERSONAS`, `BASE_RULES`). Before
  changing them, generate samples for every level and share them in the PR. Keep the hard
  limits: no looks, identity, self-harm, slurs, or invented facts about someone's real life.
- **Sentiment bands** in `src/stats.js` (`DAILY_STEPS`, `CAREER_STEPS`) are fit to the
  group's real games. If you change how raw sentiment is scored, refit them from real data
  and put the new share of games at each level in the PR.
