# Design

How the bot works and why. The full build plan, with sources for every limit, is the
[Wordle Roast Bot build plan](https://claude.ai/artifact/K5QCUJmcCjZgsNfkxNB2ZH). This file is
the in-repo summary; keep the two in sync when the design changes.

## Overview

An always-on discord.js bot on a free Render web service watches the channel for the Wordle
app's daily summary. It saves everyone's scores to Supabase, then spreads one Groq-written
roast per player across the next 16 hours. Four or five times a week it also roasts a random
player on their whole record. cron-job.org calls the bot's `/health` route every 10 minutes
so Render never puts it to sleep.

```
cron-job.org ──GET /health every 10 min──▶ ┌──────────────────────────┐
                                            │ Bot on Render (free)     │──▶ Groq (one call per roast)
Discord ──summaries, /leaderboard─────────▶ │ discord.js gateway       │
Discord ◀──roasts, replies───────────────── │ 1-minute roast scheduler │◀─▶ Supabase Postgres
                                            │ /health web route        │    (players, results, roasts, state)
                                            └──────────────────────────┘
```

Every roast is a row in the `roasts` table with a time to post, so a restart loses nothing.
On startup the bot reads any summaries it missed and posts any roast that came due while it
was down.

## Message flow

1. The Wordle app posts its summary in `CHANNEL_ID`.
2. `src/parser.js` keeps messages from `WORDLE_BOT_ID` that contain the results header, and
   pulls the score plus every player from lines like `👑 4/6: <@111> @baly \!\!`. X is
   stored as 7. Players are `<@id>` mentions or plain, markdown-escaped display names.
3. Puzzle date = the message's date in `GROUP_TIMEZONE` minus one day (each summary covers
   yesterday).
4. Plain names are always matched to a player (`resolveResults` in `src/ingest.js`), in order:
   names of people mentioned in the same message, names remembered in `player_names`, then
   an exact match from Discord's member search (nickname, display name, or username). If
   nothing matches, for example someone who left the server, the score is kept under a
   `name:<name>` placeholder player whose roasts name them in bold without a ping.
5. `saveSummary` upserts players, remembers every name they were seen under, inserts results
   with `on conflict do nothing`, and schedules the daily roasts, in one transaction.
6. `last_message_id` in `state` moves forward, so the next start resumes from there.

Checked against the real channel (Nov 2026): 162 summaries, 610 scores, 87 of them plain
names; all 87 matched a server member and none needed a placeholder.

On the very first start `last_message_id` is missing, so the catch-up reads the channel from its
first message. That's the backfill. Summaries older than 16 hours get no roasts.

## Roasts

| Roast | How many | When | Who | Based on |
| --- | --- | --- | --- | --- |
| Daily | One per player in the summary | A random time in the 16 hours after the summary arrives | That player | Their latest game |
| General | 4–5 per week, random count | Random times across the week | One player picked uniformly at random from everyone, when it posts | Their whole record |

- Times are spread with one random time per equal slot (`spreadTimes`), so posts never bunch up.
- Every roast pings only its player (`allowedMentions: { users: [id] }`).
- No quiet hours.
- Unposted daily roasts stay queued when a new summary arrives.
- If the bot was down for part of a daily window, that day's roasts spread over what's left.

### Scheduler

Every minute (`src/scheduler.js`):

1. If `general_planned_until` is less than a day away, plan the next week of general roasts.
   An advisory lock stops two instances planning at once.
2. Claim up to 3 due roasts with `for update skip locked` (status `pending` → `posting`).
3. Build stats, call Groq, sanitize, post. Success → `posted` with `body`, `message_id`,
   `posted_at`.
4. Failure → back to `pending` 10 minutes later. After 3 attempts → `failed`.

### Prompts

`src/roast.js` holds the system prompt and builds the user prompt from `src/stats.js`:

- Daily: that game's score and rank, last 7 scores, 30-day average, streak, fails this month,
  personal best, and one flag (first X in weeks, third bad day in a row, best score ever).
- General: games played, first game, average, distribution, fails, best and worst, 👑 days,
  longest streak.
- Both include the last 5 posted roasts so jokes don't repeat.

Model output is plain text. The code strips every mention and `@`, caps it at 400 characters,
and adds the single ping itself.

## /leaderboard

`period`: `week`, `month` (default), `year`, `all`. Calendar periods in `GROUP_TIMEZONE`; weeks
start on Monday. Ranked by average (X = 7), then games played. Players with fewer than half
of the period's puzzles go on a "Not enough games" line. One SQL query, no LLM call, so it
answers well inside Discord's 3-second limit.

## Data model

See `supabase/migrations/`.

| Table | Holds |
| --- | --- |
| `players` | Discord user ID (or a `name:` placeholder), display name, first puzzle date |
| `player_names` | Every lower-cased name a player has been seen under → their user ID |
| `results` | One row per player per puzzle date; primary key `(user_id, puzzle_date)` |
| `roasts` | The queue and the history: kind, player, puzzle date, `run_at`, status, attempts, body |
| `state` | `last_message_id`, `general_planned_until` |

RLS is on with no policies. The bot connects as `postgres`, which bypasses RLS; the public
Data API sees nothing.

## Hosting limits that shape the design

| Limit | Consequence |
| --- | --- |
| Render free web services sleep after 15 min without inbound traffic | cron-job.org calls `/health` every 10 min |
| 750 free instance hours per workspace per month | The bot uses ~744; keep it the only free service |
| Render may restart free services at any time; local files are lost | All state in Supabase; catch-up on every start |
| Supabase free projects pause after a week of low activity | Daily writes keep it awake |
| Groq free tier is rate-limited | One call per roast, spread out; a 429 retries later |
| Discord interactions must reply within 3 s | `/leaderboard` is one indexed query |

## Known limits

- A placeholder player isn't merged into the real player if their name matches someone
  later. That hasn't happened in the channel's history so far.
