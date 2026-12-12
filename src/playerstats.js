import { LEADERBOARD_COLOR, PERIODS, regularRank } from './leaderboard.js';
import { longestStreak, scoreLabel, streakEndingAt } from './stats.js';

/** /stats: one player's numbers for a period. Pure; the command does the queries. */

const BAR_WIDTH = 12;
const LABELS = ['1', '2', '3', '4', '5', '6', 'X'];

const round2 = (n) => Math.round(n * 100) / 100;

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st... */
export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Population variance: how spread out the player's own scores are. */
export function variance(values) {
  if (values.length === 0) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
}

/**
 * @param history the player's games in the period, oldest first: [{puzzle_date, score}]
 * @param board   leaderboardRows() for the same period: {rows, days}
 * @param latestPuzzleDate the newest puzzle anyone has a result for (for the current streak)
 * Returns null when the player has no games in the period.
 */
export function playerStats(userId, history, board, latestPuzzleDate) {
  if (history.length === 0) return null;
  const scores = history.map((g) => g.score);
  const distribution = Object.fromEntries(LABELS.map((k) => [k, 0]));
  for (const s of scores) distribution[scoreLabel(s)]++;
  const fails = distribution.X;
  const v = variance(scores);
  const last = history.length - 1;
  const row = board.rows.find((r) => r.user_id === userId);

  return {
    played: history.length,
    wins: history.length - fails,
    winRate: (history.length - fails) / history.length,
    fails,
    average: round2(scores.reduce((a, b) => a + b, 0) / scores.length),
    median: median(scores),
    stdDev: round2(Math.sqrt(v)),
    variance: round2(v),
    best: Math.min(...scores),
    worst: Math.max(...scores),
    distribution,
    crowns: row?.crowns ?? 0,
    aces: scores.filter((s) => s <= 2).length,
    // A streak is current only while the player has the newest puzzle.
    currentStreak: history[last].puzzle_date === latestPuzzleDate ? streakEndingAt(history, last) : 0,
    longestStreak: longestStreak(history),
    standing: regularRank(board, userId),
  };
}

const scoreText = (score) => `${scoreLabel(score)}/6`;

/** The score distribution as a monospace bar chart, longest bar = most common score. */
export function distributionChart(distribution) {
  const max = Math.max(1, ...Object.values(distribution));
  const width = Math.max(...Object.values(distribution).map((n) => String(n).length));
  const lines = LABELS.map((k) => {
    const n = distribution[k];
    const bar = '█'.repeat(Math.round((n / max) * BAR_WIDTH)) || (n > 0 ? '▏' : '');
    return `${k} ${String(n).padStart(width)} ${bar}`.trimEnd();
  });
  return `\`\`\`\n${lines.join('\n')}\n\`\`\``;
}

function standingText({ rank, total, minGames, played }) {
  if (rank !== null) return `${ordinal(rank)} of ${total} regulars by average`;
  const more = minGames - played;
  return `Not a regular yet (${more} more game${more === 1 ? '' : 's'})`;
}

/** Win rate as a whole percent, rounded down whenever there is an X so it never reads 100%. */
export const winPercent = ({ winRate, fails }) =>
  fails > 0 ? Math.floor(winRate * 100) : Math.round(winRate * 100);

/** Embed data for `new EmbedBuilder(data)`. The player is linked as `<@id>`, which never pings. */
export function statsEmbed(userId, period, stats) {
  const embed = {
    title: `Wordle stats · ${PERIODS[period]}`,
    color: LEADERBOARD_COLOR,
    footer: { text: 'X counts as 7 · streaks are days in a row within the period' },
  };
  if (!stats) return { ...embed, description: `<@${userId}> has no games in this period.` };
  const field = (name, value, inline = true) => ({ name, value: String(value), inline });
  return {
    ...embed,
    description: `<@${userId}>`,
    fields: [
      field('Played', stats.played),
      field('Win rate', `${winPercent(stats)}% (${stats.fails} X)`),
      field('Average', stats.average.toFixed(2)),
      field('Median', stats.median),
      field('Spread', `σ ${stats.stdDev.toFixed(2)} · variance ${stats.variance.toFixed(2)}`),
      field('Best · worst', `${scoreText(stats.best)} · ${scoreText(stats.worst)}`),
      field('Crowns 👑', stats.crowns),
      field('Solved in 1–2', stats.aces),
      field('Streak', `${stats.currentStreak} now · ${stats.longestStreak} best`),
      field('Standing', standingText({ ...stats.standing, played: stats.played }), false),
      field('Scores', distributionChart(stats.distribution), false),
    ],
  };
}

/** The whole reply, minus the EmbedBuilder wrap. Never pings anyone. */
export function statsMessage(userId, period, stats) {
  return { embeds: [statsEmbed(userId, period, stats)], allowedMentions: { parse: [] } };
}
