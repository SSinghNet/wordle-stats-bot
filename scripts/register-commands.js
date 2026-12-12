// Registers /leaderboard, /history and /stats in one server. Run once, and again after changing the command:
//   npm run register
// Guild commands show up instantly; global ones can take an hour.
import { REST, Routes } from 'discord.js';
import * as history from '../src/commands/history.js';
import * as leaderboard from '../src/commands/leaderboard.js';
import * as stats from '../src/commands/stats.js';

const { DISCORD_TOKEN, APPLICATION_ID, GUILD_ID } = process.env;
const missing = Object.entries({ DISCORD_TOKEN, APPLICATION_ID, GUILD_ID })
  .filter(([, value]) => !value)
  .map(([key]) => key);
if (missing.length > 0) {
  console.error(`Missing environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const rest = new REST().setToken(DISCORD_TOKEN);
const body = [leaderboard, history, stats].map((c) => c.data.toJSON());
const result = await rest.put(Routes.applicationGuildCommands(APPLICATION_ID, GUILD_ID), { body });
console.log(`Registered ${result.length} command(s) in guild ${GUILD_ID}`);
