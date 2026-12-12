import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EmbedBuilder } from 'discord.js';
import {
  distributionChart,
  median,
  ordinal,
  playerStats,
  statsEmbed,
  statsMessage,
  variance,
} from '../src/playerstats.js';
import { winPercent } from '../src/leaderboard.js';

const ANA = '111111111111111111';
const BEN = '222222222222222222';

const games = (pairs) => pairs.map(([puzzle_date, score]) => ({ puzzle_date, score }));
const row = (fields) => ({ fails: 0, crowns: 0, best: 3, aces: 0, ...fields });

// Ana: 4 games, 3 of them in a row up to the newest puzzle. Ben plays every day.
const anaGames = games([
  ['2026-12-01', 3],
  ['2026-12-03', 2],
  ['2026-12-04', 7],
  ['2026-12-05', 4],
]);
const board = {
  days: 5,
  rows: [
    row({ user_id: ANA, name: 'Ana', avg_score: 4, played: 4, fails: 1, crowns: 2, best: 2, aces: 1 }),
    row({ user_id: BEN, name: 'Ben', avg_score: 3.6, played: 5, crowns: 3 }),
  ],
};

test('ordinal', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal), [
    '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th',
  ]);
});

test('median and variance', () => {
  assert.equal(median([]), null);
  assert.equal(median([4, 2, 3]), 3);
  assert.equal(median([4, 2, 3, 7]), 3.5);
  assert.equal(variance([]), null);
  assert.equal(variance([3, 3, 3]), 0);
  assert.equal(variance([2, 4]), 1);
});

test('playerStats: the numbers for one period', () => {
  const s = playerStats(ANA, anaGames, board, '2026-12-05');
  assert.equal(s.played, 4);
  assert.equal(s.wins, 3);
  assert.equal(s.fails, 1);
  assert.equal(s.winRate, 0.75);
  assert.equal(s.average, 4);
  assert.equal(s.median, 3.5);
  assert.equal(s.variance, 3.5); // (1 + 4 + 9 + 0) / 4
  assert.equal(s.stdDev, 1.87);
  assert.equal(s.best, 2);
  assert.equal(s.worst, 7);
  assert.deepEqual(s.distribution, { 1: 0, 2: 1, 3: 1, 4: 1, 5: 0, 6: 0, X: 1 });
  assert.equal(s.crowns, 2);
  assert.equal(s.aces, 1);
  assert.equal(s.currentStreak, 3);
  assert.equal(s.longestStreak, 3);
  // 5 puzzles: regulars need 3 games, so both rank; Ben's 3.6 beats Ana's 4.
  assert.deepEqual(s.standing, { rank: 2, total: 2, minGames: 3 });
});

test('playerStats: the current streak needs the newest puzzle', () => {
  assert.equal(playerStats(ANA, anaGames, board, '2026-12-06').currentStreak, 0);
  assert.equal(playerStats(ANA, anaGames, board, '2026-12-06').longestStreak, 3);
});

test('playerStats: no games', () => {
  assert.equal(playerStats(ANA, [], board, '2026-12-05'), null);
});

test('distributionChart: bars scale to the most common score', () => {
  const chart = distributionChart({ 1: 0, 2: 1, 3: 12, 4: 6, 5: 0, 6: 0, X: 1 });
  assert.equal(
    chart,
    ['```', '1  0', '2  1 █', '3 12 ████████████', '4  6 ██████', '5  0', '6  0', 'X  1 █', '```'].join('\n'),
  );
  assert.match(distributionChart({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, X: 0 }), /^```\n1 0\n/);
});

test('statsEmbed: fields, standing and no-games text', () => {
  const embed = statsEmbed(ANA, 'month', playerStats(ANA, anaGames, board, '2026-12-05'));
  assert.equal(embed.title, 'Wordle stats · This month');
  assert.equal(embed.description, `<@${ANA}>`);
  const byName = Object.fromEntries(embed.fields.map((f) => [f.name, f.value]));
  assert.equal(byName['Win rate'], '75% (1 X)');
  assert.equal(byName.Average, '4.00');
  assert.equal(byName['Best · worst'], '2/6 · X/6');
  assert.equal(byName.Streak, '3 now · 3 best');
  assert.equal(byName.Standing, '2nd of 2 regulars by average');
  assert.doesNotThrow(() => new EmbedBuilder(embed).toJSON());

  const newcomer = { days: 10, rows: [row({ user_id: ANA, avg_score: 4, played: 4 })] };
  const fewer = statsEmbed(ANA, 'all', playerStats(ANA, anaGames, newcomer, '2026-12-05'));
  assert.equal(fewer.fields.find((f) => f.name === 'Standing').value, 'Not a regular yet (1 more game)');

  assert.equal(statsEmbed(BEN, 'week', null).description, `<@${BEN}> has no games in this period.`);
});

test('winPercent never reads 100% with an X', () => {
  assert.equal(winPercent({ played: 200, fails: 1 }), 99);
  assert.equal(winPercent({ played: 7, fails: 0 }), 100);
  assert.equal(winPercent({ played: 3, fails: 1 }), 66);
  assert.equal(winPercent({ played: 3, fails: 3 }), 0);
  assert.equal(winPercent({ played: 0, fails: 0 }), 0);
  // Float error would floor these one low.
  assert.equal(winPercent({ played: 100, fails: 71 }), 29);
  assert.equal(winPercent({ played: 50, fails: 21 }), 58);
  for (let played = 1; played <= 400; played++) {
    for (let wins = 0; wins <= played; wins++) {
      assert.equal(winPercent({ played, fails: played - wins }), Math.floor((wins * 100) / played));
      if (wins < played) assert.ok(winPercent({ played, fails: played - wins }) < 100);
    }
  }
});

test('statsMessage never pings', () => {
  assert.deepEqual(statsMessage(ANA, 'all', null).allowedMentions, { parse: [] });
});
