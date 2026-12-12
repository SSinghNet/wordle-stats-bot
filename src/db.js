import pg from 'pg';

// Return `date` columns as 'YYYY-MM-DD' strings instead of local-midnight Date objects.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

const MAX_ATTEMPTS = 3;
const RETRY_DELAY = '10 minutes';

export function createPool({ databaseUrl, databaseCaCert }) {
  return new pg.Pool({
    connectionString: databaseUrl,
    max: 3,
    // Supabase requires TLS. Without its CA cert we still encrypt but can't verify the server.
    ssl: databaseCaCert ? { ca: databaseCaCert } : { rejectUnauthorized: false },
  });
}

async function inTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}

// --- state -----------------------------------------------------------------

export async function getState(db, key) {
  const { rows } = await db.query('select value from state where key = $1', [key]);
  return rows[0]?.value ?? null;
}

export async function setState(db, key, value) {
  await db.query(
    `insert into state (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    [key, value],
  );
}

/** Moves last_message_id forward only; snowflakes compare numerically. */
export async function advanceLastMessageId(db, messageId) {
  await db.query(
    `insert into state (key, value) values ('last_message_id', $1)
     on conflict (key) do update set value = excluded.value
     where state.value::numeric < excluded.value::numeric`,
    [messageId],
  );
}

// --- summaries -------------------------------------------------------------

/** Saves a one-player "is playing" sighting. Safe to repeat. */
export async function saveSighting(db, { messageId, nameKey, userId, seenAt }) {
  await db.query(
    `insert into name_sightings (message_id, name_key, user_id, seen_at) values ($1, $2, $3, $4)
     on conflict do nothing`,
    [messageId, nameKey, userId, seenAt],
  );
}

/** Every sighting of these name keys up to `at`, as {nameKey, userId, seenAt}. */
/** The message ID of a player's latest result, or null if they have none. */
export async function lastResultMessageId(db, userId) {
  const { rows } = await db.query(
    `select message_id from results where user_id = $1
     order by length(message_id) desc, message_id desc limit 1`,
    [userId],
  );
  return rows[0]?.message_id ?? null;
}

/**
 * Moves a placeholder player's results and roasts to a real user and deletes the
 * placeholder, in one transaction. Does nothing (returns false) if the placeholder is gone,
 * or if both have a result or daily roast for the same day: then they are two people.
 */
export async function mergePlaceholder(pool, placeholder, userId) {
  return inTransaction(pool, async (client) => {
    await client.query("select pg_advisory_xact_lock(hashtext('wordle-bot:merge:' || $1))", [placeholder]);
    const { rows } = await client.query(
      `select
         exists (select 1 from players where user_id = $1) as found,
         exists (select 1 from results a join results b using (puzzle_date)
                 where a.user_id = $1 and b.user_id = $2)
         or exists (select 1 from roasts a join roasts b using (puzzle_date)
                    where a.kind = 'daily' and b.kind = 'daily'
                      and a.user_id = $1 and b.user_id = $2) as clash`,
      [placeholder, userId],
    );
    if (!rows[0].found || rows[0].clash) return false;

    await client.query(
      `insert into players (user_id, name, first_seen)
       select $2, name, first_seen from players where user_id = $1
       on conflict (user_id) do update set first_seen = least(players.first_seen, excluded.first_seen)`,
      [placeholder, userId],
    );
    await client.query('update results set user_id = $2 where user_id = $1', [placeholder, userId]);
    await client.query('update roasts set user_id = $2 where user_id = $1', [placeholder, userId]);
    await client.query('delete from players where user_id = $1', [placeholder]);
    return true;
  });
}

export async function sightingsOf(db, keys, at) {
  if (keys.length === 0) return [];
  const { rows } = await db.query(
    `select name_key, user_id, seen_at from name_sightings
     where name_key = any($1) and seen_at <= $2`,
    [keys, at],
  );
  return rows.map((r) => ({ nameKey: r.name_key, userId: r.user_id, seenAt: r.seen_at }));
}

/**
 * Clears everything derived from the channel and rewinds catch-up to the start, once per
 * `version`, so results get re-read with the current matching rules. Posted roasts stay
 * as history; pending daily roasts are dropped and re-planned by catch-up if still due.
 * Returns true if this call did the reset. Safe to run on two instances at once.
 */
export async function resetIngestIfOutdated(pool, version) {
  return inTransaction(pool, async (client) => {
    await client.query("select pg_advisory_xact_lock(hashtext('wordle-bot:ingest-reset'))");
    const { rows } = await client.query("select value from state where key = 'ingest_version'");
    if (rows[0]?.value === String(version)) return false;

    await client.query('delete from results');
    await client.query("delete from roasts where kind = 'daily' and status = 'pending'");
    await client.query(
      'delete from players p where not exists (select 1 from roasts r where r.user_id = p.user_id)',
    );
    // Kept players (they have posted roasts) get first_seen recomputed by catch-up.
    await client.query('update players set first_seen = current_date');
    await client.query(
      `insert into state (key, value) values ('last_message_id', '0'), ('ingest_version', $1)
       on conflict (key) do update set value = excluded.value`,
      [String(version)],
    );
    return true;
  });
}

/**
 * Saves one summary (results already resolved to user IDs) and schedules daily roasts,
 * in one transaction.
 * Safe to run twice: results and daily roasts are unique per player and puzzle date.
 */
export async function saveSummary(pool, { summary, names, dailyRoasts }) {
  return inTransaction(pool, async (client) => {
    for (const { userId } of summary.results) {
      await client.query(
        `insert into players (user_id, name, first_seen) values ($1, $2, $3)
         on conflict (user_id) do update
           set name = excluded.name,
               first_seen = least(players.first_seen, excluded.first_seen)`,
        [userId, names.get(userId) ?? 'Unknown player', summary.puzzleDate],
      );
    }

    let inserted = 0;
    for (const { userId, score } of summary.results) {
      const res = await client.query(
        `insert into results (user_id, puzzle_date, score, message_id) values ($1, $2, $3, $4)
         on conflict do nothing`,
        [userId, summary.puzzleDate, score, summary.messageId],
      );
      inserted += res.rowCount;
    }

    let scheduled = 0;
    for (const { userId, runAt } of dailyRoasts) {
      const res = await client.query(
        `insert into roasts (kind, user_id, puzzle_date, run_at) values ('daily', $1, $2, $3)
         on conflict do nothing`,
        [userId, summary.puzzleDate, runAt],
      );
      scheduled += res.rowCount;
    }

    return { inserted, scheduled };
  });
}

// --- roast queue -----------------------------------------------------------

/** Plans the next week of general roasts if the current plan ends within a day. */
export async function ensureGeneralPlan(pool, now, plan) {
  return inTransaction(pool, async (client) => {
    // Only one instance plans at a time (two can overlap during a deploy).
    await client.query('select pg_advisory_xact_lock(hashtext($1))', ['general_plan']);
    const until = await getState(client, 'general_planned_until');
    const horizon = now.getTime() + 24 * 3600_000;
    if (until && Date.parse(until) > horizon) return 0;

    const from = until && Date.parse(until) > now.getTime() ? new Date(until) : now;
    const { runAts, until: nextUntil } = plan(from);
    for (const runAt of runAts) {
      await client.query(`insert into roasts (kind, run_at) values ('general', $1)`, [runAt]);
    }
    await setState(client, 'general_planned_until', nextUntil.toISOString());
    return runAts.length;
  });
}

/** Puts roasts stuck in `posting` (the bot died mid-post) back in the queue. */
export async function releaseStuckRoasts(db) {
  const { rowCount } = await db.query(
    `update roasts set status = 'pending'
     where status = 'posting' and run_at < now() - interval '10 minutes'`,
  );
  return rowCount;
}

/** Claims the oldest due roast. `skip locked` stops two instances claiming the same row. */
export async function claimDueRoast(db) {
  const { rows } = await db.query(
    `update roasts set status = 'posting', attempts = attempts + 1
     where id = (
       select id from roasts
       where status = 'pending' and run_at <= now()
       order by run_at
       limit 1
       for update skip locked
     )
     returning id, kind, user_id, puzzle_date, attempts`,
  );
  return rows[0] ?? null;
}

export async function markRoastPosted(db, id, { userId, body, messageId }) {
  await db.query(
    `update roasts
     set status = 'posted', user_id = $2, body = $3, message_id = $4, posted_at = now()
     where id = $1`,
    [id, userId, body, messageId],
  );
}

/** Retries 10 minutes later, or gives up after MAX_ATTEMPTS. */
export async function markRoastFailed(db, id) {
  await db.query(
    `update roasts
     set status = case when attempts >= $2 then 'failed' else 'pending' end,
         run_at = now() + interval '${RETRY_DELAY}'
     where id = $1`,
    [id, MAX_ATTEMPTS],
  );
}

/** Puts a roast back in the queue after `seconds`, without using up an attempt (rate limits). */
export async function deferRoast(db, id, seconds) {
  await db.query(
    `update roasts
     set status = 'pending', attempts = greatest(attempts - 1, 0),
         run_at = now() + make_interval(secs => $2)
     where id = $1`,
    [id, seconds],
  );
}

export async function recentRoastBodies(db, limit = 15) {
  const { rows } = await db.query(
    `select body from roasts where status = 'posted' order by posted_at desc limit $1`,
    [limit],
  );
  return rows.map((r) => r.body);
}

// --- players and stats -----------------------------------------------------

/** A uniformly random player who has at least one result. */
export async function pickRandomPlayer(db) {
  const { rows } = await db.query(
    `select p.user_id, p.name from players p
     where exists (select 1 from results r where r.user_id = p.user_id)
     order by random() limit 1`,
  );
  return rows[0] ?? null;
}

export async function getPlayerName(db, userId) {
  const { rows } = await db.query('select name from players where user_id = $1', [userId]);
  return rows[0]?.name ?? 'Unknown player';
}

/** Every game a player has played, oldest first. */
export async function playerHistory(db, userId) {
  const { rows } = await db.query(
    'select puzzle_date, score from results where user_id = $1 order by puzzle_date',
    [userId],
  );
  return rows;
}

/** Everyone's score on one puzzle, for ranking a daily roast. */
export async function dayScores(db, puzzleDate) {
  const { rows } = await db.query(
    'select user_id, score from results where puzzle_date = $1',
    [puzzleDate],
  );
  return rows;
}

/** The Wordle summary a player's result for that day came from, if any. */
export async function resultMessageId(db, userId, puzzleDate) {
  const { rows } = await db.query(
    'select message_id from results where user_id = $1 and puzzle_date = $2',
    [userId, puzzleDate],
  );
  return rows[0]?.message_id ?? null;
}

/** Average score across every game anyone has played (X = 7), to two decimals. */
export async function groupAverage(db) {
  const { rows } = await db.query('select round(avg(score)::numeric, 2)::float as avg from results');
  return rows[0].avg;
}

/**
 * Where a player's average ranks among regulars (10+ games), best first.
 * Returns {rank, total}; rank is null if the player has fewer than 10 games.
 */
export async function careerStanding(db, userId) {
  const { rows } = await db.query(
    `with avgs as (
       select user_id, avg(score) as avg from results group by user_id having count(*) >= 10
     )
     select (select count(*)::int from avgs) as total,
            (select 1 + count(*)::int from avgs a, avgs me
              where me.user_id = $1 and a.avg < me.avg) as rank,
            exists (select 1 from avgs where user_id = $1) as regular`,
    [userId],
  );
  const { total, rank, regular } = rows[0];
  return { total, rank: regular ? rank : null };
}

/** Days on which the player had the group's best score. */
export async function crownCount(db, userId) {
  const { rows } = await db.query(
    `select count(*)::int as crowns
     from results r
     join (select puzzle_date, min(score) as best from results group by puzzle_date) b
       using (puzzle_date)
     where r.user_id = $1 and r.score = b.best`,
    [userId],
  );
  return rows[0].crowns;
}

/** How many games a player has, for /history paging. */
export async function gameCount(db, userId) {
  const { rows } = await db.query('select count(*)::int as n from results where user_id = $1', [userId]);
  return rows[0].n;
}

/**
 * One page of a player's games, newest first, each with their place that day
 * (1 + players who scored better, so ties share a place) and how many played.
 */
export async function historyPage(db, userId, limit, offset) {
  const { rows } = await db.query(
    `select r.puzzle_date, r.score,
            (select count(*)::int from results d where d.puzzle_date = r.puzzle_date) as players,
            (select 1 + count(*)::int from results d
              where d.puzzle_date = r.puzzle_date and d.score < r.score) as rank
     from results r
     where r.user_id = $1
     order by r.puzzle_date desc
     limit $2 offset $3`,
    [userId, limit, offset],
  );
  return rows;
}

/** A player's games from `startDate` on, oldest first. */
export async function playerHistorySince(db, userId, startDate) {
  const { rows } = await db.query(
    'select puzzle_date, score from results where user_id = $1 and puzzle_date >= $2 order by puzzle_date',
    [userId, startDate],
  );
  return rows;
}

/** The newest puzzle date anyone has a result for, or null. */
export async function latestPuzzleDate(db) {
  const { rows } = await db.query('select max(puzzle_date) as latest from results');
  return rows[0].latest;
}

export async function leaderboardRows(db, startDate) {
  const { rows } = await db.query(
    `with period as (
       select * from results where puzzle_date >= $1
     ), best as (
       select puzzle_date, min(score) as best from period group by puzzle_date
     )
     select p.user_id,
            pl.name,
            round(avg(p.score)::numeric, 2)::float as avg_score,
            count(*)::int as played,
            (count(*) filter (where p.score = 7))::int as fails,
            (count(*) filter (where p.score = b.best))::int as crowns,
            min(p.score)::int as best,
            (count(*) filter (where p.score <= 2))::int as aces
     from period p
     join best b using (puzzle_date)
     join players pl using (user_id)
     group by p.user_id, pl.name
     order by avg_score asc, played desc`,
    [startDate],
  );
  const { rows: days } = await db.query(
    'select count(distinct puzzle_date)::int as days from results where puzzle_date >= $1',
    [startDate],
  );
  return { rows, days: days[0].days };
}
