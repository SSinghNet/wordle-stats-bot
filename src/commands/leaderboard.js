import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { localDate, periodStart } from '../dates.js';
import { leaderboardRows } from '../db.js';
import { formatLeaderboard } from '../leaderboard.js';

export const data = new SlashCommandBuilder()
  .setName('leaderboard')
  .setDescription('Wordle leaderboard')
  .addStringOption((option) =>
    option
      .setName('period')
      .setDescription('Time period (default: this month)')
      .setRequired(false)
      .addChoices(
        { name: 'This week', value: 'week' },
        { name: 'This month', value: 'month' },
        { name: 'This year', value: 'year' },
        { name: 'All time', value: 'all' },
      ),
  );

export async function execute(interaction, { pool, config }) {
  const period = interaction.options.getString('period') ?? 'month';
  const today = localDate(new Date(), config.timeZone);
  const board = await leaderboardRows(pool, periodStart(period, today));
  await interaction.reply({
    embeds: [new EmbedBuilder(formatLeaderboard(period, board))],
    allowedMentions: { parse: [] },
  });
}
