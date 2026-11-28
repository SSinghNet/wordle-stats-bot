-- Plain names in Wordle summaries are resolved from dated sightings instead of a timeless
-- name -> user map. People change nicknames and names get reused (one person's old nickname
-- can be someone else's username), so a name only means something near the time it was seen.
--
-- A sighting is a one-player "<name> is playing" message from the Wordle app: it shows the
-- name the player had that day and carries their user ID in its interaction metadata.
create table name_sightings (
  message_id  text primary key,          -- the "is playing" message
  name_key    text not null,             -- lower-cased, unescaped name
  user_id     text not null,             -- Discord ID of the player who started the game
  seen_at     timestamptz not null
);
create index name_sightings_name_key_seen_at_idx on name_sightings (name_key, seen_at);

alter table name_sightings enable row level security;

-- The old map matched historical names against current ones and misfiled results.
-- Results are rebuilt from the channel on the next start (see `ingest_version` in ingest.js).
drop table player_names;
