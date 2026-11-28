import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAILY_WINDOW_MS,
  dailyWindowEnd,
  GENERAL_PLAN_MS,
  planDailyRoasts,
  planGeneralRoasts,
  spreadTimes,
} from '../src/schedule.js';
import { nextLocalMidnight } from '../src/dates.js';

// Deterministic pseudo-random numbers for repeatable tests.
function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const players = Array.from({ length: 10 }, (_, i) => `user${i}`);
const summaryAt = new Date('2026-11-20T14:00:00Z');
// 4 AM in Honolulu, so local midnight comes after the 16-hour mark and the 16 hours apply.
const TZ = 'Pacific/Honolulu';

test('spreadTimes puts one time in each equal slot', () => {
  const times = spreadTimes(4, 0, 400, seeded());
  times.forEach((t, i) => {
    assert.ok(t.getTime() >= i * 100 && t.getTime() < (i + 1) * 100);
  });
});

test('one daily roast per player, all inside the 16-hour window', () => {
  const plan = planDailyRoasts(players, summaryAt, summaryAt, TZ, seeded());
  assert.equal(plan.length, players.length);
  assert.deepEqual(plan.map((p) => p.userId).sort(), [...players].sort());
  for (const { runAt } of plan) {
    assert.ok(runAt >= summaryAt);
    assert.ok(runAt.getTime() < summaryAt.getTime() + DAILY_WINDOW_MS);
  }
});

test('a late start spreads roasts over what is left of the window', () => {
  const now = new Date(summaryAt.getTime() + 10 * 3_600_000);
  const plan = planDailyRoasts(players, summaryAt, now, TZ, seeded());
  assert.equal(plan.length, players.length);
  for (const { runAt } of plan) {
    assert.ok(runAt >= now);
    assert.ok(runAt.getTime() < summaryAt.getTime() + DAILY_WINDOW_MS);
  }
});

test('summaries older than the window get no roasts', () => {
  const now = new Date(summaryAt.getTime() + DAILY_WINDOW_MS);
  assert.deepEqual(planDailyRoasts(players, summaryAt, now, TZ), []);
  assert.deepEqual(planDailyRoasts([], summaryAt, summaryAt, TZ), []);
});

test('4 or 5 general roasts across the next week', () => {
  const random = seeded(7);
  for (let i = 0; i < 50; i++) {
    const from = new Date('2026-11-20T00:00:00Z');
    const { runAts, until } = planGeneralRoasts(from, random);
    assert.ok(runAts.length === 4 || runAts.length === 5);
    assert.equal(until.getTime(), from.getTime() + GENERAL_PLAN_MS);
    for (const t of runAts) assert.ok(t >= from && t < until);
  }
});

test('general posts are always at least ~20 hours apart, even across weeks', () => {
  const HOUR = 3_600_000;
  for (let seed = 0; seed < 200; seed++) {
    let n = seed;
    const random = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
    const week1 = planGeneralRoasts(new Date(0), random);
    const week2 = planGeneralRoasts(week1.until, random);
    const times = [...week1.runAts, ...week2.runAts].map((d) => d.getTime());
    for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 20 * HOUR);
  }
});

test('daily posts finish by local midnight when that comes before 16 hours', () => {
  const tz = 'America/New_York';
  // 11:47 AM ET: midnight ET (12h later) comes before the 16-hour mark.
  const noon = new Date('2026-11-28T16:47:00Z');
  assert.equal(new Date(dailyWindowEnd(noon, tz)).toISOString(), '2026-11-29T05:00:00.000Z');
  const plan = planDailyRoasts(['a', 'b', 'c'], noon, noon, tz, seeded());
  for (const { runAt } of plan) assert.ok(runAt.getTime() < Date.parse('2026-11-29T05:00:00Z'));
  // 2:00 AM ET: 16 hours (6 PM) comes first.
  const early = new Date('2026-11-28T07:00:00Z');
  assert.equal(dailyWindowEnd(early, tz), early.getTime() + DAILY_WINDOW_MS);
});

test('nextLocalMidnight handles DST changes', () => {
  const tz = 'America/New_York';
  // Clocks go back on 2026-11-01 (EDT -> EST) and forward on 2026-03-08.
  assert.equal(nextLocalMidnight(new Date('2026-10-31T16:00:00Z'), tz).toISOString(), '2026-11-01T04:00:00.000Z');
  assert.equal(nextLocalMidnight(new Date('2026-11-01T16:00:00Z'), tz).toISOString(), '2026-11-02T05:00:00.000Z');
  assert.equal(nextLocalMidnight(new Date('2026-03-08T16:00:00Z'), tz).toISOString(), '2026-03-09T04:00:00.000Z');
  assert.equal(nextLocalMidnight(new Date('2026-11-28T12:00:00Z'), 'UTC').toISOString(), '2026-11-29T00:00:00.000Z');
});
