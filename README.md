# wordle-stats-bot

A Discord bot that tracks your group's Wordle scores and roasts (or compliments) everyone about them.

- Reads the Wordle app's daily summary and saves every score to Supabase.
- Roasts or compliments each player on their latest game at a random time before midnight (at most 16 hours after the summary).
- Four or five times a week, roasts or compliments a random player on their whole record.
- `/leaderboard` ranks the group over a calendar week, month, quarter or year, the last 7, 30 or 365 days, or all time.
- `/history` lists a player's games, newest first, and `/stats` shows their numbers (win rate, average, median, spread, streaks, score distribution).

Built with discord.js, Supabase Postgres and Groq, and hosted on a free Render web service.

## Quick start

```bash
cp .env.example .env   # fill in the values
npm ci
npm test
npm run register       # adds /leaderboard, /history and /stats to your server
npm start
```

Full setup, from the Discord Developer Portal to Render and cron-job.org: [docs/setup.md](docs/setup.md).
How it works: [docs/plan.md](docs/plan.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Every change goes through a pull request.
