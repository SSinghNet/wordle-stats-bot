-- Wordle stats bot: initial schema.
-- Paste into Supabase -> SQL Editor, or run with `supabase db push`.

create table players (
  user_id     text primary key,          -- Discord user ID
  name        text not null,             -- display name, refreshed on each summary
  first_seen  date not null
);

create table results (
  user_id     text not null references players (user_id),
  puzzle_date date not null,
  score       smallint not null check (score between 1 and 7),  -- 7 = X (failed)
  message_id  text not null,             -- the Wordle summary it came from
  primary key (user_id, puzzle_date)
);
create index results_puzzle_date_idx on results (puzzle_date);

-- Both the roast queue (pending rows) and the roast history (posted rows).
create table roasts (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('daily', 'general')),
  user_id     text references players (user_id),  -- general: picked when posted
  puzzle_date date,                      -- daily only: the game being roasted
  run_at      timestamptz not null,      -- when to post
  status      text not null default 'pending'
              check (status in ('pending', 'posting', 'posted', 'failed')),
  attempts    smallint not null default 0,
  body        text,                      -- exactly what was posted
  message_id  text,                      -- the bot's Discord post
  posted_at   timestamptz
);
create unique index roasts_daily_once on roasts (user_id, puzzle_date) where kind = 'daily';
create index roasts_due_idx on roasts (run_at) where status = 'pending';
create index roasts_user_id_idx on roasts (user_id);

create table state (
  key   text primary key,
  value text not null
);
-- rows: ('last_message_id', '<snowflake>'), ('general_planned_until', '<ISO timestamp>')

-- The bot connects as `postgres`, which bypasses RLS. With RLS on and no
-- policies, Supabase's public Data API can't read or write these tables.
alter table players enable row level security;
alter table results enable row level security;
alter table roasts  enable row level security;
alter table state   enable row level security;
