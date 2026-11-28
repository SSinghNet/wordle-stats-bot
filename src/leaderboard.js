import { isDiscordId } from './names.js';

const TITLES = {
  week: 'This week',
  month: 'This month',
  year: 'This year',
  all: 'All time',
};

export const LEADERBOARD_COLOR = 0x6aaa64;
const DESCRIPTION_LIMIT = 4096;
const MEDALS = ['🥇', '🥈', '🥉'];

const escapeMarkdown = (text) => String(text).replace(/[\\*_~`|>]/g, '\\$&');

/** A real player is linked as `<@id>` (renders as a name, never pings); a placeholder is bold. */
const playerLabel = (row) => (isDiscordId(row.user_id) ? `<@${row.user_id}>` : `**${escapeMarkdown(row.name)}**`);

/**
 * Joins as many items as fit in `budget` characters, ending with "…and N more" when some are
 * left out.
 */
function fitItems(items, separator, budget) {
  for (let kept = items.length; kept >= 0; kept--) {
    const shown = items.slice(0, kept);
    if (kept < items.length) shown.push(`…and ${items.length - kept} more`);
    const text = shown.join(separator);
    if (text.length <= budget) return text;
  }
  return '';
}

/**
 * Builds /leaderboard embed data (rows already sorted by average, then games played).
 * Players with fewer than half of the period's puzzles are listed separately.
 * The result is plain data for `new EmbedBuilder(data)`.
 */
export function formatLeaderboard(period, { rows, days }) {
  const embed = {
    title: `Wordle leaderboard · ${TITLES[period]}`,
    color: LEADERBOARD_COLOR,
    footer: { text: `${days} puzzle${days === 1 ? '' : 's'} so far · ranked by average, X counts as 7` },
  };
  if (rows.length === 0) return { ...embed, description: 'No games yet.' };

  const minGames = Math.ceil(days / 2);
  const ranked = rows.filter((r) => r.played >= minGames);
  const tooFew = rows.filter((r) => r.played < minGames);

  const rankedLines = ranked.map(
    (r, i) =>
      `${MEDALS[i] ?? `**${i + 1}.**`} ${playerLabel(r)} · **${r.avg_score.toFixed(2)}** avg · ` +
      `${r.played} played · ${r.fails} X · 👑 ${r.crowns}`,
  );
  const tooFewHeader = `**Not enough games** (fewer than ${minGames})\n`;
  const reserve = tooFew.length > 0 ? 2 + tooFewHeader.length + 32 : 0;

  let description =
    rankedLines.length > 0
      ? fitItems(rankedLines, '\n', DESCRIPTION_LIMIT - reserve)
      : 'Nobody has played enough games yet.';
  if (tooFew.length > 0) {
    const prefix = `${description}\n\n${tooFewHeader}`;
    const names = tooFew.map((r) => `${playerLabel(r)} (${r.played})`);
    description = prefix + fitItems(names, ', ', DESCRIPTION_LIMIT - prefix.length);
  }
  return { ...embed, description };
}
