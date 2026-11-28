import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EmbedBuilder } from 'discord.js';
import { LEADERBOARD_COLOR, formatLeaderboard } from '../src/leaderboard.js';

const ANA = '111111111111111111';
const BEN = '222222222222222222';
const DEV = '444444444444444444';

const fourPlayers = {
  days: 10,
  rows: [
    { user_id: ANA, name: 'Ana', avg_score: 3.2, played: 10, fails: 0, crowns: 4 },
    { user_id: BEN, name: 'Ben', avg_score: 3.5, played: 6, fails: 1, crowns: 2 },
    { user_id: 'name:cy', name: 'Cy', avg_score: 4.0, played: 5, fails: 0, crowns: 1 },
    { user_id: DEV, name: 'Dev', avg_score: 2.0, played: 2, fails: 0, crowns: 2 },
  ],
};

test('formatLeaderboard ranks regulars with medals and lists players with too few games', () => {
  assert.deepEqual(formatLeaderboard('month', fourPlayers), {
    title: 'Wordle leaderboard · This month',
    color: LEADERBOARD_COLOR,
    footer: { text: '10 puzzles so far · ranked by average, X counts as 7' },
    description: [
      `🥇 <@${ANA}> · **3.20** avg · 10 played · 0 X · 👑 4`,
      `🥈 <@${BEN}> · **3.50** avg · 6 played · 1 X · 👑 2`,
      '🥉 **Cy** · **4.00** avg · 5 played · 0 X · 👑 1',
      '',
      '**Not enough games** (fewer than 5)',
      `<@${DEV}> (2)`,
    ].join('\n'),
  });
});

test('formatLeaderboard numbers places after the top 3', () => {
  const rows = ['5', '6', '7', '8'].map((d, i) => ({
    user_id: d.repeat(18),
    name: `P${i}`,
    avg_score: 3 + i / 10,
    played: 3,
    fails: 0,
    crowns: 0,
  }));
  const { description } = formatLeaderboard('week', { days: 3, rows });
  assert.equal(description.split('\n')[3], `**4.** <@${'8'.repeat(18)}> · **3.30** avg · 3 played · 0 X · 👑 0`);
});

test('formatLeaderboard escapes markdown in placeholder names', () => {
  const rows = [{ user_id: 'name:a_b', name: 'a_b*', avg_score: 4, played: 1, fails: 0, crowns: 0 }];
  const { description } = formatLeaderboard('all', { days: 1, rows });
  assert.ok(description.startsWith('🥇 **a\\_b\\*** ·'));
});

test('formatLeaderboard with no games', () => {
  assert.deepEqual(formatLeaderboard('week', { days: 0, rows: [] }), {
    title: 'Wordle leaderboard · This week',
    color: LEADERBOARD_COLOR,
    footer: { text: '0 puzzles so far · ranked by average, X counts as 7' },
    description: 'No games yet.',
  });
});

test('formatLeaderboard when nobody has played enough', () => {
  const rows = [{ user_id: ANA, name: 'Ana', avg_score: 3, played: 1, fails: 0, crowns: 1 }];
  const { description, footer } = formatLeaderboard('year', { days: 5, rows });
  assert.equal(description, `Nobody has played enough games yet.\n\n**Not enough games** (fewer than 3)\n<@${ANA}> (1)`);
  assert.equal(footer.text, '5 puzzles so far · ranked by average, X counts as 7');
});

test('formatLeaderboard stays inside the embed description limit', () => {
  const player = (n, played) => ({
    user_id: String(100000000000000000n + BigInt(n)),
    name: `P${n}`,
    avg_score: 4,
    played,
    fails: 0,
    crowns: 0,
  });
  const rows = [
    ...Array.from({ length: 200 }, (_, n) => player(n, 10)),
    ...Array.from({ length: 200 }, (_, n) => player(1000 + n, 1)),
  ];
  const { description } = formatLeaderboard('all', { days: 10, rows });
  assert.ok(description.length <= 4096);
  assert.match(description, /…and \d+ more\n\n\*\*Not enough games\*\*/);
  assert.match(description, /…and \d+ more$/);
});

test('formatLeaderboard data is accepted by EmbedBuilder', () => {
  const data = formatLeaderboard('month', fourPlayers);
  assert.deepEqual(new EmbedBuilder(data).toJSON(), data);
});
