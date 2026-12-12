# Design

How the bot works and why. The full build plan, with sources for every limit, is the
[Wordle Roast Bot build plan](https://claude.ai/artifact/K5QCUJmcCjZgsNfkxNB2ZH). This file is
the in-repo summary; keep the two in sync when the design changes.

## Overview

An always-on discord.js bot on a free Render web service watches the channel for the Wordle
app's daily summary. It saves everyone's scores to Supabase, then spreads one Groq-written
post per player between the summary and midnight in `GROUP_TIMEZONE` (16 hours at most). A post roasts or compliments the player, depending
on how they did. Four or five times a week it also posts about a random player's whole
record. cron-job.org calls the bot's `/health` route every 10 minutes so Render never puts it
to sleep.

```
cron-job.org ──GET /health every 10 min──▶ ┌──────────────────────────┐
                                            │ Bot on Render (free)     │──▶ Groq (one call per roast)
Discord ──summaries, slash commands───────▶ │ discord.js gateway       │
Discord ◀──roasts, replies───────────────── │ 1-minute roast scheduler │◀─▶ Supabase Postgres
                                            │ /health web route        │    (players, results, roasts, state)
                                            └──────────────────────────┘
```

Every post is a row in the `roasts` table with a time to post, so a restart loses nothing.
On startup the bot reads any summaries it missed and posts any roast that came due while it
was down.

## Message flow

1. The Wordle app posts its summary in `CHANNEL_ID`. During the day it also posts
   "`<name>` is playing" when someone starts a game (edited later to "was playing", or
   "`a` and `b` were playing").
2. A one-player "is/was playing" message is saved as a **sighting** in `name_sightings`: the
   name as shown that day plus the user ID from the message's interaction metadata (whoever
   pressed "Play now!"). Multi-player messages are skipped, since the presser isn't always
   the first name.
3. `src/parser.js` keeps messages from `WORDLE_BOT_ID` that contain the results header, and
   pulls the score plus every player from lines like `👑 4/6: <@111> @baly \!\!`. X is
   stored as 7. Players are `<@id>` mentions or plain, markdown-escaped display names.
4. Puzzle date = the message's date in `GROUP_TIMEZONE` minus one day (each summary covers
   yesterday).
5. Plain names are matched by user ID, never by anyone's current name (`resolveResults` in
   `src/ingest.js`, `assignNames` in `src/names.js`). People rename, and names get reused:
   one player's old nickname can be another player's username today. So each plain name
   goes to the user it was sighted under most often in the 7 days before the summary
   (latest sighting breaks ties). The summary's names are assigned together, strongest
   first; a user gets at most one name, and users mentioned in the summary get none. A name
   with no sighting that week takes its latest earlier sighting.
6. Only a fresh summary (under 2 days old, so live ones) with an unsighted name falls back to
   current names: people mentioned in the same message, then an exact match from Discord's
   member search. Anything else is kept under a `name:<name>` placeholder player whose
   roasts name them in bold without a ping.
   When someone is first seen playing under that name (an "is playing" sighting) within 7
   days after the placeholder's last result, the placeholder merges into them
   (`mergePlaceholder` in `src/db.js`): its results and roasts move over and the placeholder
   is deleted, in one transaction. If both have a result for the same day they are two
   people, and nothing merges.
7. `saveSummary` upserts players, inserts results with `on conflict do nothing`, and
   schedules the daily roasts, in one transaction.
8. `last_message_id` in `state` moves forward, so the next start resumes from there. Catch-up
   saves it once per 100-message batch rather than per message, and logs progress every 5000
   messages.

Checked against the real channel's full history (Nov 2026): 1,433 one-player sightings and
291 plain names in summaries. 290 resolve from sightings, each name to one consistent player
per period (including one player's two successive nicknames). The one miss is the first
summary, posted before any "is playing" message existed; it gets a placeholder.

`INGEST_VERSION` in `src/ingest.js` is stored in `state`. When the code's version is newer,
the next start clears results, pending daily posts and players with no posted roasts, then
rewinds `last_message_id` to `0`, so catch-up rebuilds everything from the channel under the
new rules. Bump it when a matching fix should apply to history.

On the very first start `last_message_id` is missing, so the catch-up reads the channel from its
first message. That's the backfill. Summaries whose window has closed get no posts.

## Roasts and compliments

Each post gets a sentiment level from -5 to +5. Positive levels get a compliment, 0 a dry
shrug or light tease, and negative levels a roast. The code and the `roasts` table still call
every post a roast.

| Post | How many | When | Who | Based on |
| --- | --- | --- | --- | --- |
| Daily | One per player in the summary | A random time from the summary's post time until midnight in `GROUP_TIMEZONE`, or 16 hours if that comes first | That player | Their latest game |
| General | 4–5 per week, random count | Random times across the week | One player picked uniformly at random from everyone, when it posts | Their whole record |

- Times are spread with one random time per equal slot (`spreadTimes`), so posts never bunch up.
- Every post pings only its player (`allowedMentions: { users: [id] }`).
- A daily post replies to the summary its game came from, so the scores are one tap away. The
  reply doesn't ping the summary's author (`repliedUser: false`), and still posts if the summary
  was deleted. Discord replies only work within one channel, so this happens only when
  `POST_CHANNEL_ID` equals `CHANNEL_ID`; otherwise daily posts are plain messages.
- No quiet hours.
- Unposted daily roasts stay queued when a new summary arrives.
- If the bot was down for part of a daily window, that day's roasts spread over what's left.

### Sentiment level

`src/stats.js` computes a raw value, then `toLevel` bands it into a level.

- Daily (`dailyRaw`): a base by score (1/6 +4, 2/6 +3, 3/6 +1.5, 4/6 0, 5/6 -1.5, 6/6 -3,
  X -4). Then +1 for the group's best that day, -1 for dead last with a score worse than 4,
  +1 for best score ever, -1 for the third bad day in a row, and ±0.75 per point versus their
  own 30-day average, capped at ±1.5.
- General: the group's average minus the player's average.
- Each level outward is rarer, so ±5 is rare. The thresholds were fit to the group's real game
  history on 2026-11-28, with separate positive and negative bands because the data is
  lopsided; see `DAILY_STEPS` and `CAREER_STEPS`. Daily posts aim for about 45% / 30% / 18% /
  10% / 5% of games per side at |level| >= 1..5, leaving about 10% neutral. In career posts only
  the single best and single worst player reach ±5. Refit them if the scoring changes.

### Scheduler

Every minute (`src/scheduler.js`):

1. If `general_planned_until` is less than a day away, plan the next week of general roasts.
   An advisory lock stops two instances planning at once.
2. Claim up to 3 due roasts with `for update skip locked` (status `pending` → `posting`).
3. Build stats, call Groq, sanitize, post. Success → `posted` with `body`, `message_id`,
   `posted_at`.
4. Failure → back to `pending` 10 minutes later. After 3 attempts → `failed`.
5. A Groq 429 is not a failure: the roast goes back to `pending` after Groq's `retry-after`
   (1 minute to 1 hour), keeps its attempt, and the tick stops claiming more roasts.

### Prompts

`src/roast.js` builds the system prompt from three parts (`systemPrompt(level)`):

- `LEVELS`: one instruction per level, from -5 to +5. Intensity ramps up sharply at ±4 and ±5.
- `PERSONAS`, picked by the level's sign:
  - Compliments: sincere and a little dorky, in the style of Jess from New Girl; zero or one emoji.
  - 0: a dry, deadpan shrug.
  - Roasts: mean, unhinged and cursing. Threats are fine; blunt beats a long metaphor.
- `BASE_RULES`: sound like a person typing fast in a group chat, not an AI being quirky.
  Speak straight to the player ("you"), never by name (the ping already names them), all
  lowercase, one or two short sentences, no guesses, letters or opponents (the bot can't see
  them), never the level number. No narrating its own reaction, at most one comparison, and a
  list of worn-out phrases to avoid. The post doesn't have to be about Wordle, but never
  touches looks, identity, self-harm or slurs, and never invents facts about someone's
  real life.
- Each persona carries two or three example lines for the feel, which the model is told not
  to copy. Short examples steer the model better than lists of banned phrases.
- Emojis only on compliments: `sanitizeRoast` strips them from shrugs and roasts.

The stats only set the level. The user prompt carries no numbers, only these facts if true:

- Daily: a 1/6, an X, or the group's best or worst score that day.
- General: the group's best or worst record (among players with 10+ games, `careerStanding`).
- Both include the last 15 posted posts so jokes don't repeat.

Model: `qwen/qwen3.8-27b` on Groq (picked over `openai/gpt-oss-20b` and `-120b` from side-by-side
samples). `sanitizeRoast` strips every mention, `@` and `<think>` block (and emojis unless it's a compliment), lowercases the
text and caps it at 400 characters; the code adds the single ping itself.

## /leaderboard

Options: `period` and `sort` (below). Periods, all in `GROUP_TIMEZONE`: calendar `week` (starts
on Monday), `month` (default), `quarter` and `year`; rolling `last7`, `last30` and `last365`,
the N puzzles before today (each summary is for yesterday's puzzle); and `all`. One SQL query, no LLM call, so it answers well inside
Discord's 3-second limit.

The reply is a Wordle-green embed with one line per player: a medal for the top 3 (or the
rank), the player linked as `<@id>`, then their stats with the sorted-by stat first in bold, e.g.
`🥇 <@id> — **3.75 avg** · 24 played · 0 X · 👑 13`. Mentions in embeds never ping, and every
reply sets `allowedMentions: { parse: [] }`. Placeholder players are bold. The footer has the
puzzle count and the sort. X counts as 7. Win rates (here and in `/stats`) are whole percents rounded
down, so any X keeps them under 100%.

Sorts, each best first with tie-breaks: average (then games played), games played (then
average), win rate (then games, average), crowns (then average), solved in 1 or 2 (then
average), best score (then average), fewest X (then games, average). Full ties go by name.

Below the embed: a period select, a sort select, and ◀ / page x of y / ▶ / ⇅ Reverse / Show
everyone (or Regulars only). Ten players a page, ranks continue across pages, and a reversed view
has no medals. "Regulars" means at least half of the period's puzzles (capped at 20 games); the rest are listed under
"Not enough games" on the last page. "Show everyone" ranks them all.

Nothing is stored. Each component's customId holds the view it leads to,
`lb:<slot>:<period>:<sort>:<n|r>:<reg|all>:<page>`, so clicks survive restarts. Ids are
validated, and an invalid one gets an ephemeral "out of date" reply. The person who ran the
command updates the message in place. Anyone else gets an ephemeral copy at the view they picked,
and they can then page through it themselves.

## /history

Option: `user` (default: whoever ran it). A Wordle-green embed lists the player's games, newest
first, ten a page: date, score, their place that day (1 + players who scored better, so ties
share it) out of how many played, and 👑 for the day's best. ◀ / page x of y / ▶ buttons appear
when there is more than one page. Like `/leaderboard`, nothing is stored: each button's customId
is `hist:<slot>:<userId>:<page>`, validated on click, and the page is clamped to the last one.
The person who ran it pages in place; anyone else gets an ephemeral copy. Two small queries
(a count, then one page). Pings nobody.

## /stats

Options: `user` (default: whoever ran it) and `period` (the `/leaderboard` periods, default
`all`). One embed: games played, win rate and X count, average, median, spread (standard
deviation and variance of their scores), best and worst, crowns, games solved in 1 or 2, the
current and longest streak of puzzle days in a row within the period (current only while they
have the newest puzzle), their rank by average among the period's regulars (same rule as
`/leaderboard`) or how many more games they need, and a bar chart of their scores. X counts as 7.
Built from the player's games, the period's leaderboard rows and the newest puzzle date, read in
parallel; the numbers are computed in `src/playerstats.js`. Pings nobody.

Register commands (`npm run register`) only after the deploy that adds them is live. Until
then an older instance answers an unknown command with an ephemeral "not ready yet" instead
of letting it time out.

## Data model

See `supabase/migrations/`.

| Table | Holds |
| --- | --- |
| `players` | Discord user ID (or a `name:` placeholder), display name, first puzzle date |
| `name_sightings` | One-player "is playing" messages: name key, user ID, time seen |
| `results` | One row per player per puzzle date; primary key `(user_id, puzzle_date)` |
| `roasts` | The queue and the history: kind, player, puzzle date, `run_at`, status, attempts, body |
| `state` | `last_message_id`, `general_planned_until`, `ingest_version` |

RLS is on with no policies. The bot connects as `postgres`, which bypasses RLS; the public
Data API sees nothing.

## Hosting limits that shape the design

| Limit | Consequence |
| --- | --- |
| Render free web services sleep after 15 min without inbound traffic | cron-job.org calls `/health` every 10 min |
| 750 free instance hours per workspace per month | The bot uses ~744; keep it the only free service |
| Render may restart free services at any time; local files are lost | All state in Supabase; catch-up on every start |
| Supabase free projects pause after a week of low activity | Daily writes keep it awake |
| Groq free tier is rate-limited | One call per roast, spread out; a 429 waits for `retry-after` without using an attempt |
| Discord interactions must reply within 3 s | `/leaderboard`, `/history` and `/stats` are a few small indexed queries |

## Known limits

- A placeholder merges only on a sighting within 7 days of its last result. A matching
  current name or mention alone never merges it, because names get reused.
- A plain name for someone who only ever joined other people's games (never pressed "Play
  now!" first) has no sightings. In a fresh summary it falls back to current names; in
  history it becomes a placeholder.
- `/history` and `/stats` take a Discord user, so a `name:` placeholder player can't be looked
  up until it merges into a real user. Their games still count on `/leaderboard`.
