import assert from 'node:assert/strict';
import { test } from 'node:test';
import { careerStats, dailyStats } from '../src/stats.js';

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
