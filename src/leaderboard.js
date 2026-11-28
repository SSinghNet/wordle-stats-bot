const TITLES = {
  week: 'This week',
  month: 'This month',
  year: 'This year',
  all: 'All time',
};

/**
 * Formats /leaderboard rows (already sorted by average, then games played).
 * Players with fewer than half of the period's puzzles go on a separate line.
 */
export function formatLeaderboard(period, { rows, days }) {
  const title = `**Wordle leaderboard: ${TITLES[period]}**`;
  if (rows.length === 0) return `${title}\nNo games yet.`;

  const minGames = Math.ceil(days / 2);
  const ranked = rows.filter((r) => r.played >= minGames);
  const tooFew = rows.filter((r) => r.played < minGames);

  const lines = ranked.map(
    (r, i) =>
      `**${i + 1}.** ${r.name} — avg ${r.avg_score.toFixed(2)} · ${r.played} played · ${r.fails} X · 👑 ${r.crowns}`,
  );
  if (lines.length === 0) lines.push('Nobody has played enough games yet.');
  if (tooFew.length > 0) {
    lines.push('', `Not enough games: ${tooFew.map((r) => `${r.name} (${r.played})`).join(', ')}`);
  }
  return [title, `${days} puzzle${days === 1 ? '' : 's'} so far`, '', ...lines].join('\n');
}
