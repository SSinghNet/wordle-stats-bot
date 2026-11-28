import { addDays } from './dates.js';

const FAIL = 7;

export const scoreLabel = (score) => (score === FAIL ? 'X' : String(score));

const average = (scores) =>
  scores.length === 0 ? null : Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100;

/** Consecutive puzzle days played, ending at the last game in `history`. */
function streakEndingAt(history, index) {
  let streak = 1;
  for (let i = index; i > 0; i--) {
    if (addDays(history[i - 1].puzzle_date, 1) !== history[i].puzzle_date) break;
    streak++;
  }
  return streak;
}

function longestStreak(history) {
  let best = 0;
  let run = 0;
  history.forEach((game, i) => {
    run = i > 0 && addDays(history[i - 1].puzzle_date, 1) === game.puzzle_date ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

/**
 * Stats for a daily roast: one player's game on `puzzleDate` in context.
 * @param history this player's games, oldest first: [{puzzle_date, score}]
 * @param dayScores everyone's scores that day: [{user_id, score}]
 */
export function dailyStats(userId, history, dayScores, puzzleDate) {
  const index = history.findIndex((g) => g.puzzle_date === puzzleDate);
  if (index === -1) return null;
  const upTo = history.slice(0, index + 1);
  const game = history[index];

  const rank = 1 + dayScores.filter((s) => s.score < game.score).length;
  const last7 = upTo.slice(-7).map((g) => g.score);
  const from30 = addDays(puzzleDate, -29);
  const last30 = upTo.filter((g) => g.puzzle_date >= from30).map((g) => g.score);
  const month = puzzleDate.slice(0, 7);
  const failsThisMonth = upTo.filter((g) => g.puzzle_date.startsWith(month) && g.score === FAIL).length;
  const before = upTo.slice(0, -1).map((g) => g.score);
  const previousBest = before.length ? Math.min(...before) : null;

  let flag = null;
  if (game.score === FAIL && !before.slice(-21).includes(FAIL)) flag = 'first X in weeks';
  else if (last7.length >= 3 && last7.slice(-3).every((s) => s >= 5)) flag = 'third bad day in a row';
  else if (previousBest !== null && game.score < previousBest) flag = 'best score ever';

  return {
    userId,
    puzzleDate,
    score: scoreLabel(game.score),
    rank,
    groupSize: dayScores.length,
    last7: last7.map(scoreLabel),
    average30: average(last30),
    streak: streakEndingAt(upTo, index),
    failsThisMonth,
    personalBest: scoreLabel(Math.min(...upTo.map((g) => g.score))),
    flag,
  };
}

/** Stats for a general roast: a player's whole record. */
export function careerStats(userId, history, crowns) {
  if (history.length === 0) return null;
  const scores = history.map((g) => g.score);
  const distribution = Object.fromEntries(['1', '2', '3', '4', '5', '6', 'X'].map((k) => [k, 0]));
  for (const s of scores) distribution[scoreLabel(s)]++;

  return {
    userId,
    gamesPlayed: history.length,
    firstGame: history[0].puzzle_date,
    average: average(scores),
    distribution,
    fails: distribution.X,
    best: scoreLabel(Math.min(...scores)),
    worst: scoreLabel(Math.max(...scores)),
    crowns,
    longestStreak: longestStreak(history),
  };
}
