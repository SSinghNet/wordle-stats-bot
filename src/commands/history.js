import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { gameCount, historyPage } from '../db.js';
import { HISTORY_PAGE_SIZE, clampPage, historyMessage, parseHistoryId } from '../history.js';

export const data = new SlashCommandBuilder()
  .setName('history')
  .setDescription("A player's recent Wordle games")
  .addUserOption((option) =>
    option.setName('user').setDescription('Whose games (default: yours)').setRequired(false),
  );

/** Component customIds this command owns. */
export const ownsComponent = (customId) => customId.startsWith('hist:');

async function render(userId, requestedPage, { pool }) {
  const total = await gameCount(pool, userId);
  const page = clampPage(requestedPage, total);
  const games = total === 0 ? [] : await historyPage(pool, userId, HISTORY_PAGE_SIZE, page * HISTORY_PAGE_SIZE);
  const message = historyMessage(userId, games, page, total);
  return { ...message, embeds: message.embeds.map((e) => new EmbedBuilder(e)) };
}

export async function execute(interaction, ctx) {
  const user = interaction.options.getUser('user') ?? interaction.user;
  await interaction.reply(await render(user.id, 0, ctx));
}

/**
 * Paging buttons. The person who ran /history changes the message in place; anyone else
 * gets their own ephemeral copy at the page they picked.
 */
export async function handleComponent(interaction, ctx) {
  const target = parseHistoryId(interaction.customId);
  if (!target) {
    await interaction.reply({
      content: 'This history is out of date. Run /history again.',
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
    return;
  }
  const ownerId = interaction.message?.interactionMetadata?.user?.id;
  const reply = await render(target.userId, target.page, ctx);
  if (ownerId === interaction.user.id) await interaction.update(reply);
  else await interaction.reply({ ...reply, flags: MessageFlags.Ephemeral });
}
