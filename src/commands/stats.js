import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { localDate, periodStart } from '../dates.js';
import { latestPuzzleDate, leaderboardRows, playerHistorySince } from '../db.js';
import { PERIODS } from '../leaderboard.js';
import { playerStats, statsMessage } from '../playerstats.js';

const DEFAULT_PERIOD = 'all';

export const data = new SlashCommandBuilder()
  .setName('stats')
  .setDescription("A player's Wordle stats")
  .addUserOption((option) =>
    option.setName('user').setDescription('Whose stats (default: yours)').setRequired(false),
  )
  .addStringOption((option) =>
    option
      .setName('period')
      .setDescription('Time period (default: all time)')
      .setRequired(false)
      .addChoices(...Object.entries(PERIODS).map(([value, name]) => ({ name, value }))),
  );

export async function execute(interaction, { pool, config }) {
  const user = interaction.options.getUser('user') ?? interaction.user;
  const period = interaction.options.getString('period') ?? DEFAULT_PERIOD;
  const start = periodStart(period, localDate(new Date(), config.timeZone));
  const [history, board, latest] = await Promise.all([
    playerHistorySince(pool, user.id, start),
    leaderboardRows(pool, start),
    latestPuzzleDate(pool),
  ]);
  const message = statsMessage(user.id, period, playerStats(user.id, history, board, latest));
  await interaction.reply({ ...message, embeds: message.embeds.map((e) => new EmbedBuilder(e)) });
}
