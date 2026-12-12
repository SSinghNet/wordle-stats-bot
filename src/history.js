import { LEADERBOARD_COLOR } from './leaderboard.js';
import { isDiscordId } from './names.js';
import { ordinal } from './playerstats.js';
import { scoreLabel } from './stats.js';

/**
 * /history is stateless like /leaderboard: each button's customId carries the page it leads to.
 *
 *   hist:<slot>:<userId>:<page>
 *
 * slot   prev | page | next (customIds must be unique within a message)
 * userId the Discord user whose games are shown
 * page   0-based; clamped to the last page when rendering
 */

export const HISTORY_PAGE_SIZE = 10;
const SLOTS = ['prev', 'page', 'next'];
const MAX_PAGE = 9999;

export const encodeHistoryId = (slot, userId, page) => ['hist', slot, userId, page].join(':');

/** Parses a customId (user-supplied, so validated strictly). Returns {userId, page} or null. */
export function parseHistoryId(customId) {
  if (typeof customId !== 'string' || customId.length > 100) return null;
  const parts = customId.split(':');
  if (parts.length !== 4 || parts[0] !== 'hist') return null;
  const [, slot, userId, page] = parts;
  if (!SLOTS.includes(slot) || !isDiscordId(userId) || !/^\d{1,4}$/.test(page)) return null;
  return { userId, page: Number(page) };
}

export const historyPages = (total) => Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));

/** The requested page, clamped to the pages that exist. */
export const clampPage = (page, total) => Math.min(Math.max(0, page), historyPages(total) - 1);

/** One line per game, e.g. "`2026-12-10` **3/6** · 1st of 6 👑". */
export function historyLines(games) {
  return games.map((g) => {
    const crown = g.rank === 1 ? ' 👑' : '';
    return `\`${g.puzzle_date}\` **${scoreLabel(g.score)}/6** · ${ordinal(g.rank)} of ${g.players}${crown}`;
  });
}

/**
 * Embed data for `new EmbedBuilder(data)`.
 * @param games one page of the player's games, newest first: [{puzzle_date, score, rank, players}]
 * @param total how many games the player has in all
 */
export function historyEmbed(userId, games, total) {
  const embed = {
    title: 'Wordle history',
    color: LEADERBOARD_COLOR,
    footer: { text: 'Newest first · rank is the place that day, ties share it · 👑 best of the day' },
  };
  if (total === 0) return { ...embed, description: `<@${userId}> has no games yet.` };
  const header = `<@${userId}> · ${total} game${total === 1 ? '' : 's'}`;
  return { ...embed, description: [header, '', ...historyLines(games)].join('\n') };
}

const button = (customId, label, disabled = false) => ({ type: 2, style: 2, custom_id: customId, label, disabled });

/** ◀ / page x of y / ▶ (raw API data). No buttons when everything fits on one page. */
export function historyComponents(userId, page, total) {
  const pages = historyPages(total);
  if (pages === 1) return [];
  return [
    {
      type: 1,
      components: [
        button(encodeHistoryId('prev', userId, Math.max(0, page - 1)), '◀', page === 0),
        button(encodeHistoryId('page', userId, page), `${page + 1} / ${pages}`, true),
        button(encodeHistoryId('next', userId, Math.min(MAX_PAGE, page + 1)), '▶', page >= pages - 1),
      ],
    },
  ];
}

/** The whole reply or update, minus the EmbedBuilder wrap. Never pings anyone. */
export function historyMessage(userId, games, page, total) {
  return {
    embeds: [historyEmbed(userId, games, total)],
    components: historyComponents(userId, page, total),
    allowedMentions: { parse: [] },
  };
}
