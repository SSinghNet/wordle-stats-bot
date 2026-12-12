import { addDays } from './dates.js';

const FAIL = 7;

export const scoreLabel = (score) => (score === FAIL ? 'X' : String(score));

const average = (scores) =>
  scores.length === 0 ? null : Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100;

/** Consecutive puzzle days played, ending at `history[index]`. */
export function streakEndingAt(history, index) {
  let streak = 1;
  for (let i = index; i > 0; i--) {
    if (addDays(history[i - 1].puzzle_date, 1) !== history[i].puzzle_date) break;
    streak++;
  }
  return streak;
}

export function longestStreak(history) {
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
    scoreValue: game.score,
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

// Sentiment runs from -5 (catastrophic) to +5 (legendary). Positive gets a compliment,
// negative a roast, zero a shrug. Each level outward is rarer than the last, so ±5 is truly
// extreme. The bands are |raw| thresholds for levels 1..5, fit to the real results on
// 2026-11-28. Roasts and compliments fall unevenly in the data, so each side has its own.
export const MAX_LEVEL = 5;

// Daily: fit to 1,873 games so each side gets about 45% / 30% / 18% / 10% / 5% of games at
// |level| >= 1..5, leaving about 10% neutral.
const DAILY_STEPS = {
  pos: [0.4, 1.25, 3, 3.5, 4],
  neg: [0.75, 2.25, 3.75, 5, 6.5],
};

// Career: the player's average-score edge over the group, fit to the 15 players with 10+
// games. Only the single best and single worst player reach ±5 (about 5% each), with some
// margin past the cut so they don't flip back and forth.
const CAREER_STEPS = {
  pos: [0.1, 0.25, 0.38, 0.5, 0.65],
  neg: [0.1, 0.25, 0.38, 0.55, 0.85],
};

function toLevel(raw, { pos, neg }) {
  const steps = raw < 0 ? neg : pos;
  const level = steps.filter((step) => Math.abs(raw) >= step).length;
  return raw < 0 ? -level : level;
}

// Raw points for a daily game by score (index = score, 7 = X).
const DAILY_BASE = [null, 4, 3, 1.5, 0, -1.5, -3, -4];

/** Raw points for a daily game: its score, adjusted for the group and the player's usual. */
export function dailyRaw(stats) {
  let raw = DAILY_BASE[stats.scoreValue];
  if (stats.groupSize > 1 && stats.rank === 1) raw += 1; // the group's best that day
  if (stats.groupSize > 1 && stats.rank === stats.groupSize && stats.scoreValue > 4) raw -= 1; // dead last
  if (stats.flag === 'best score ever') raw += 1;
  if (stats.flag === 'third bad day in a row') raw -= 1;
  if (stats.average30 !== null) {
    // Better or worse than their own 30-day average, capped at ±1.5.
    raw += Math.max(-1.5, Math.min(1.5, (stats.average30 - stats.scoreValue) * 0.75));
  }
  return raw;
}

/** How good a daily game was, from -5 to +5. */
export const dailySentiment = (stats) => toLevel(dailyRaw(stats), DAILY_STEPS);

/** How good a player's whole record is, from -5 to +5, by how far they beat the group. */
export function careerSentiment(stats) {
  if (stats.groupAverage === null || stats.groupAverage === undefined) return 0;
  return toLevel(stats.groupAverage - stats.average, CAREER_STEPS); // lower average is better
}

/** Stats for a general roast: a player's whole record. */
export function careerStats(userId, history, crowns, groupAverage = null) {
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
    groupAverage,
  };
}
