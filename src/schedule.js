import { nextLocalMidnight } from './dates.js';

const HOUR_MS = 3_600_000;

export const DAILY_WINDOW_MS = 16 * HOUR_MS;
export const GENERAL_PLAN_MS = 7 * 24 * HOUR_MS;
export const GENERAL_PER_WEEK = [4, 5];

function shuffle(items, random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Splits [start, start + span) into `count` equal slots and picks a random time inside
 * each. `margin` (0 to 0.5) keeps each time that share of a slot away from both slot edges,
 * so two neighbouring times are always at least 2 × margin slots apart.
 */
export function spreadTimes(count, start, span, random = Math.random, margin = 0) {
  const slot = span / count;
  return Array.from(
    { length: count },
    (_, i) => new Date(start + (i + margin + random() * (1 - 2 * margin)) * slot),
  );
}

// General posts sit in the middle 40% of their slot: with 5 a week that's at least
// 0.6 × 1.4 days ≈ 20 hours between any two, including across the edge of a week.
export const GENERAL_MARGIN = 0.3;

/** When a summary's daily posts must be done: 16 hours after it, or local midnight if sooner. */
export function dailyWindowEnd(summaryAt, timeZone) {
  return Math.min(summaryAt.getTime() + DAILY_WINDOW_MS, nextLocalMidnight(summaryAt, timeZone).getTime());
}

/**
 * One random time per player between the summary's post time and the window end
 * (16 hours later, or midnight in the group's timezone if that comes first).
 * If the bot was down for part of that window, the roasts spread over what's left.
 * Returns [] for a summary older than the window (backfill history gets no roasts).
 */
export function planDailyRoasts(userIds, summaryAt, now, timeZone, random = Math.random) {
  const end = dailyWindowEnd(summaryAt, timeZone);
  const start = Math.max(summaryAt.getTime(), now.getTime());
  if (userIds.length === 0 || start >= end) return [];

  const times = spreadTimes(userIds.length, start, end - start, random);
  return shuffle(userIds, random).map((userId, i) => ({ userId, runAt: times[i] }));
}

/** 4–5 general roast times across the week starting at `from`. */
export function planGeneralRoasts(from, random = Math.random) {
  const [min, max] = GENERAL_PER_WEEK;
  const count = min + Math.floor(random() * (max - min + 1));
  return {
    runAts: spreadTimes(count, from.getTime(), GENERAL_PLAN_MS, random, GENERAL_MARGIN),
    until: new Date(from.getTime() + GENERAL_PLAN_MS),
  };
}
