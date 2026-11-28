import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { localDate, periodStart } from '../dates.js';
import { leaderboardRows } from '../db.js';
import { DEFAULT_STATE, PERIODS, SORTS, leaderboardMessage, stateFromComponent } from '../leaderboard.js';

export const data = new SlashCommandBuilder()
  .setName('leaderboard')
  .setDescription('Wordle leaderboard')
  .addStringOption((option) =>
    option
      .setName('period')
      .setDescription('Time period (default: this month)')
      .setRequired(false)
      .addChoices(...Object.entries(PERIODS).map(([value, name]) => ({ name, value }))),
  )
  .addStringOption((option) =>
    option
      .setName('sort')
      .setDescription('Sort by (default: average score)')
      .setRequired(false)
      .addChoices(...Object.entries(SORTS).map(([value, sort]) => ({ name: sort.label, value }))),
  );

/** Component customIds this command owns. */
export const ownsComponent = (customId) => customId.startsWith('lb:');

async function render(state, { pool, config }) {
  const today = localDate(new Date(), config.timeZone);
  const board = await leaderboardRows(pool, periodStart(state.period, today));
  const message = leaderboardMessage(board, state);
  return { ...message, embeds: message.embeds.map((e) => new EmbedBuilder(e)) };
}

export async function execute(interaction, ctx) {
  const state = {
    ...DEFAULT_STATE,
    period: interaction.options.getString('period') ?? DEFAULT_STATE.period,
    sort: interaction.options.getString('sort') ?? DEFAULT_STATE.sort,
  };
  await interaction.reply(await render(state, ctx));
}

/**
 * Selects and buttons. The person who ran /leaderboard changes the message in place;
 * anyone else gets their own ephemeral copy at the view they picked, which they can then drive.
 */
export async function handleComponent(interaction, ctx) {
  const state = stateFromComponent(interaction.customId, interaction.values ?? []);
  if (!state) {
    await interaction.reply({
      content: 'This leaderboard is out of date. Run /leaderboard again.',
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
    return;
  }
  const ownerId = interaction.message?.interactionMetadata?.user?.id;
  const reply = await render(state, ctx);
  if (ownerId === interaction.user.id) await interaction.update(reply);
  else await interaction.reply({ ...reply, flags: MessageFlags.Ephemeral });
}
