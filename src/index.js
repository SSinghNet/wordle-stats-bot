import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import * as history from './commands/history.js';
import * as leaderboard from './commands/leaderboard.js';
import * as stats from './commands/stats.js';
import { loadConfig } from './config.js';
import { createPool, releaseStuckRoasts } from './db.js';
import { createGroq } from './groq.js';
import { startHealthServer } from './health.js';
import { catchUp, handleChannelMessage } from './ingest.js';
import { log } from './log.js';
import { startScheduler } from './scheduler.js';

const config = loadConfig();
const pool = createPool(config);
const groq = createGroq(config);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // privileged: enable it in the Developer Portal
  ],
});

const ctx = { pool, groq, client, config };
const commands = new Map([leaderboard, history, stats].map((c) => [c.data.name, c]));

// Render needs the port bound quickly, so start this before logging in.
const server = startHealthServer({ port: config.port, isDiscordReady: () => client.isReady() });
log.info(`Health server listening on ${config.port}`);

let stopScheduler = null;

client.once(Events.ClientReady, async (ready) => {
  log.info(`Logged in as ${ready.user.tag}`);
  try {
    const released = await releaseStuckRoasts(pool);
    if (released) log.warn(`Requeued ${released} roasts left mid-post`);
    const channel = await client.channels.fetch(config.channelId);
    await catchUp(channel, ctx);
  } catch (err) {
    log.error('Catch-up failed:', err);
  }
  stopScheduler = startScheduler(ctx);
});

client.on(Events.MessageCreate, async (message) => {
  if (message.channelId !== config.channelId) return;
  try {
    await handleChannelMessage(message, ctx);
  } catch (err) {
    log.error(`Failed to handle message ${message.id}:`, err);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  let run;
  let label;
  if (interaction.isChatInputCommand()) {
    const command = commands.get(interaction.commandName);
    // A command registered before this version deployed: answer instead of timing out.
    run = command
      ? () => command.execute(interaction, ctx)
      : () =>
          interaction.reply({
            content: 'That command isn\'t ready yet. Try again in a few minutes.',
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
          });
    label = `/${interaction.commandName}`;
  } else if (interaction.isMessageComponent()) {
    // Selects and buttons carry their whole state in the customId; see src/leaderboard.js
    // and src/history.js.
    const command = [...commands.values()].find((c) => c.ownsComponent?.(interaction.customId));
    if (!command) return;
    run = () => command.handleComponent(interaction, ctx);
    label = `Component ${interaction.customId}`;
  } else {
    return;
  }
  try {
    await run();
  } catch (err) {
    log.error(`${label} failed:`, err);
    const reply = {
      content: 'Something went wrong. Try again in a minute.',
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    };
    if (interaction.replied || interaction.deferred) await interaction.followUp(reply).catch(() => {});
    else await interaction.reply(reply).catch(() => {});
  }
});

process.on('unhandledRejection', (err) => log.error('Unhandled rejection:', err));

async function shutdown(signal) {
  log.info(`${signal} received, shutting down`);
  stopScheduler?.();
  server.close();
  await client.destroy();
  await pool.end();
  process.exit(0);
}
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));

await client.login(config.discordToken);
