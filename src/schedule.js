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
 * Splits [start, start + span) into `count` equal slots and picks a random
 * time inside each, so posts are random but never bunch up.
 */
export function spreadTimes(count, start, span, random = Math.random) {
  const slot = span / count;
  return Array.from({ length: count }, (_, i) => new Date(start + (i + random()) * slot));
}

/**
 * One random time per player in the 16 hours after the summary arrived.
 * If the bot was down for part of that window, the roasts spread over what's left.
 * Returns [] for a summary older than the window (backfill history gets no roasts).
 */
export function planDailyRoasts(userIds, summaryAt, now, random = Math.random) {
  const end = summaryAt.getTime() + DAILY_WINDOW_MS;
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
    runAts: spreadTimes(count, from.getTime(), GENERAL_PLAN_MS, random),
    until: new Date(from.getTime() + GENERAL_PLAN_MS),
  };
}
