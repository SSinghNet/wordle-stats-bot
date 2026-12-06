## What and why

<!-- What changes, and the reason. Link the issue: "Closes #12". -->

## How it was checked

- [ ] `npm test` passes
- [ ] New logic in a pure module has tests in `test/`
- [ ] Anything checked against the live bot or database is described here

## Checklist

- [ ] Every write is still safe to repeat (unique keys, `on conflict do nothing`, `skip locked`)
- [ ] Every message sets `allowedMentions`; posts ping only their own player
- [ ] Schema changes are a new file in `supabase/migrations/`, with RLS on
- [ ] New env vars are in `.env.example`, `src/config.js`, `render.yaml` and `docs/setup.md`
- [ ] Every player in a summary is matched; plain names fall back to `name:`, never dropped
- [ ] No migration, or it is in its own PR, ordered as in `CONTRIBUTING.md` step 7
- [ ] If this code depends on a migration, that migration's PR is merged and pushed to production
- [ ] `docs/plan.md` matches the new behavior
- [ ] No real player names or IDs in tests or fixtures
