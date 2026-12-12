# Setup

From zero to a running bot. Every service here has a free tier that covers it.

## 1. Discord

1. In the [Developer Portal](https://discord.com/developers/applications), create an
   application, open **Bot**, and copy the token → `DISCORD_TOKEN`.
2. Under **Privileged Gateway Intents**, turn on **Message Content Intent**. Without it,
   message text is empty.
3. **OAuth2 → URL Generator**: scopes `bot` and `applications.commands`; permissions
   **View Channel**, **Read Message History**, **Send Messages**. Open the URL and add the bot.
4. If the Wordle channel or the roast channel is private, add the bot's role to it.
5. Turn on Developer Mode (User Settings → Advanced) and copy:
   - `APPLICATION_ID`: Developer Portal → General Information
   - `GUILD_ID`: right-click the server icon
   - `CHANNEL_ID`: right-click the channel the Wordle app posts in
   - `POST_CHANNEL_ID`: right-click the channel roasts go to (use a private test channel first)
   - `WORDLE_BOT_ID`: right-click the Wordle app's name

## 2. Supabase

The production project `wordle-stats-bot` is linked in the main checkout's `supabase/` and
the schema is already pushed. Its `DATABASE_URL` belongs only in Render. For local runs, make
a separate project (or a branch database), load the schema with
`supabase db push --db-url "<its URL>"` without relinking (percent-encode special
characters in the password), and put its URL in your `.env`.

To set up production from scratch, link it in the main checkout only, never in a worktree
or to a test project. Relink only when production itself moves to a new project. Push from
an up-to-date `main` (`git pull --ff-only` first):

```bash
supabase link --project-ref <ref>
supabase db push
supabase db advisors --linked
```

Then **Connect → Session pooler** (port 5432) → `DATABASE_URL`, for Render only (step 5).
Your local `.env` gets the test project's pooler URL the same way. Don't add `?sslmode=...`;
the code sets TLS. Optionally download the CA certificate from **Database Settings** and put
its PEM text in `DATABASE_CA_CERT` so the server certificate is verified.

## 3. Groq

[console.groq.com](https://console.groq.com) → API Keys → `GROQ_API_KEY`. `GROQ_MODEL`
defaults to `qwen/qwen3.8-27b`; check it's still on Groq's models page.

## 4. Run locally

```bash
cp .env.example .env   # fill in every value, with the test database and a test channel
npm ci
npm test
npm run register       # once: adds /leaderboard, /history and /stats to your server
                       # (after adding a command, re-run once the new deploy is live)
npm start
```

`DATABASE_URL` must be the test project's, never production's: a local bot on the
production database claims and uses up real roasts. `GROUP_TIMEZONE` is your group's IANA
timezone, such as `America/New_York`.

## 5. Render

1. Render dashboard → **New → Blueprint** → pick `SSinghNet/wordle-stats-bot`. It reads
   `render.yaml` and creates one free web service.
2. Fill in the values it asks for (everything marked `sync: false`).
3. After the deploy, check `https://<service>.onrender.com/health` returns
   `{"ok":true,"discord":"ready"}`.

Keep this the only free web service in the workspace: the bot uses about 744 of the 750 free
instance hours each month.

## 6. cron-job.org

Create a job: URL `https://<service>.onrender.com/health`, every 10 minutes, method GET.
Render sleeps a free service after 15 minutes without inbound traffic, and the bot's
connection to Discord doesn't count.

## 7. Launch checklist

- [ ] `npm test` passes

Check the rest on the Render deploy, which is the only bot on the production database.

- [ ] First start backfilled; per-player counts match a few days checked by hand
- [ ] Restarting inserts nothing twice and schedules nothing twice
- [ ] cron-job.org shows a 200 every 10 minutes
- [ ] A new summary schedules one roast per player within 16 hours, each pinging only that player
- [ ] A general roast posts: `insert into roasts (kind, run_at) values ('general', now());`
- [ ] `/leaderboard` works for each period
- [ ] `/history` pages through a player's games, and `/stats` works for each period
- [ ] Switch `POST_CHANNEL_ID` to the real channel and redeploy
