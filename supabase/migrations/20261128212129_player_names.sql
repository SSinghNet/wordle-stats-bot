-- Some Wordle summaries list players as plain text ("@baly \!\!") instead of <@id> mentions.
-- Every name a player has been seen under (username, display name, server nickname) maps
-- back to their Discord ID, so plain names resolve without asking Discord each time.
create table player_names (
  name_key  text primary key,            -- lower-cased, unescaped name
  user_id   text not null references players (user_id)
);
create index player_names_user_id_idx on player_names (user_id);

alter table player_names enable row level security;
