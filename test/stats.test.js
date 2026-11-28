import assert from 'node:assert/strict';
import { test } from 'node:test';
import { careerSentiment, careerStats, dailySentiment, dailyStats } from '../src/stats.js';

const history = [
  { puzzle_date: '2026-11-10', score: 4 },
  { puzzle_date: '2026-11-11', score: 3 },
  { puzzle_date: '2026-11-13', score: 5 }, // missed the 12th: streak resets
  { puzzle_date: '2026-11-14', score: 6 },
  { puzzle_date: '2026-11-15', score: 5 },
];

test('dailyStats for a third bad day in a row', () => {
  const day = [
    { user_id: 'me', score: 5 },
    { user_id: 'a', score: 3 },
    { user_id: 'b', score: 5 },
  ];
  const stats = dailyStats('me', history, day, '2026-11-15');
  assert.equal(stats.score, '5');
  assert.equal(stats.rank, 2); // tied with b, behind a
  assert.equal(stats.groupSize, 3);
  assert.deepEqual(stats.last7, ['4', '3', '5', '6', '5']);
  assert.equal(stats.streak, 3);
  assert.equal(stats.failsThisMonth, 0);
  assert.equal(stats.personalBest, '3');
  assert.equal(stats.flag, 'third bad day in a row');
});

test('dailyStats flags a first X and ignores later games', () => {
  const withX = [...history, { puzzle_date: '2026-11-16', score: 7 }, { puzzle_date: '2026-11-17', score: 2 }];
  const stats = dailyStats('me', withX, [{ user_id: 'me', score: 7 }], '2026-11-16');
  assert.equal(stats.score, 'X');
  assert.equal(stats.failsThisMonth, 1);
  assert.equal(stats.personalBest, '3'); // the later 2 doesn't count yet
  assert.equal(stats.flag, 'first X in weeks');
});

test('dailyStats flags a best-ever score', () => {
  const best = [...history, { puzzle_date: '2026-11-16', score: 2 }];
  assert.equal(dailyStats('me', best, [], '2026-11-16').flag, 'best score ever');
});

test('dailyStats returns null when the player missed that day', () => {
  assert.equal(dailyStats('me', history, [], '2026-11-12'), null);
});

test('careerStats', () => {
  const stats = careerStats('me', [...history, { puzzle_date: '2026-11-16', score: 7 }], 2);
  assert.equal(stats.gamesPlayed, 6);
  assert.equal(stats.firstGame, '2026-11-10');
  assert.equal(stats.average, 5);
  assert.deepEqual(stats.distribution, { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2, 6: 1, X: 1 });
  assert.equal(stats.fails, 1);
  assert.equal(stats.best, '3');
  assert.equal(stats.worst, 'X');
  assert.equal(stats.crowns, 2);
  assert.equal(stats.longestStreak, 4);
  assert.equal(careerStats('me', [], 0), null);
});

const day = (over) => ({ scoreValue: 4, rank: 2, groupSize: 5, flag: null, average30: 4, ...over });

test('dailySentiment: average games are neutral, extremes need everything to line up', () => {
  assert.equal(dailySentiment(day()), 0);
  assert.equal(dailySentiment(day({ scoreValue: 3 })), 2);
  assert.equal(dailySentiment(day({ scoreValue: 5, rank: 3 })), -2);
  // A 2/6 that beats their usual is already the top; so is a crowned best-ever 1/6.
  assert.equal(dailySentiment(day({ scoreValue: 2 })), 5);
  assert.equal(dailySentiment(day({ scoreValue: 1, rank: 1, flag: 'best score ever' })), 5);
  // A plain X is bad; it takes dead last on top of it to reach -5.
  assert.equal(dailySentiment(day({ scoreValue: 7, rank: 4 })), -4);
  assert.equal(dailySentiment(day({ scoreValue: 7, rank: 5 })), -5);
  assert.equal(dailySentiment(day({ scoreValue: 7, rank: 5, flag: 'third bad day in a row' })), -5);
});

test('dailySentiment is not linear: one score apart can be one level or three', () => {
  // The bands follow how rare each level is, not equal steps of raw points.
  const lv = (s) => dailySentiment(day({ scoreValue: s }));
  assert.equal(lv(3) - lv(4), 2);
  assert.equal(lv(2) - lv(3), 3);
  assert.equal(lv(4) - lv(5), 2);
  assert.equal(lv(5) - lv(6), 1);
  assert.equal(lv(6) - lv(7), 1);
});

test('careerSentiment scales with the gap to the group average, harsher bands for roasts', () => {
  const c = (average) => careerSentiment({ average, groupAverage: 4 });
  assert.equal(c(4), 0);
  assert.equal(c(3.85), 1);
  assert.equal(c(3.6), 3);
  assert.equal(c(3.2), 5);
  assert.equal(c(4.3), -2);
  assert.equal(c(4.8), -4);
  assert.equal(c(5.2), -5);
  // The same 0.75 gap is +5 above the group but only -4 below it.
  assert.equal(c(3.25), 5);
  assert.equal(c(4.75), -4);
  assert.equal(careerSentiment({ average: 3, groupAverage: null }), 0);
});
