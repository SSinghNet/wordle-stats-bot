import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatLeaderboard } from '../src/leaderboard.js';
import { MAX_ROAST_CHARS, roastMessage, sanitizeRoast } from '../src/roast.js';

test('sanitizeRoast strips anything that could ping', () => {
  const out = sanitizeRoast('"Hey @everyone, <@123> and <@&456> in <#789>: @here nice X."');
  assert.equal(out.includes('@'), false);
  assert.equal(out.includes('<'), false);
  assert.equal(out, 'Hey everyone, and in : here nice X.');
});

test('sanitizeRoast caps the length at a word boundary', () => {
  const out = sanitizeRoast('word '.repeat(200));
  assert.ok(out.length <= MAX_ROAST_CHARS);
  assert.ok(out.endsWith('word…'));
});

test('roastMessage pings only its player', () => {
  const id = '111111111111111111';
  assert.deepEqual(roastMessage(id, 'Nice X.', 'Ana'), {
    content: `<@${id}> Nice X.`,
    allowedMentions: { users: [id], parse: [] },
  });
});

test('formatLeaderboard ranks regulars and lists players with too few games', () => {
  const text = formatLeaderboard('month', {
    days: 10,
    rows: [
      { name: 'Ana', avg_score: 3.2, played: 10, fails: 0, crowns: 4 },
      { name: 'Ben', avg_score: 3.5, played: 6, fails: 1, crowns: 2 },
      { name: 'Cy', avg_score: 2.0, played: 2, fails: 0, crowns: 2 },
    ],
  });
  assert.equal(
    text,
    [
      '**Wordle leaderboard: This month**',
      '10 puzzles so far',
      '',
      '**1.** Ana — avg 3.20 · 10 played · 0 X · 👑 4',
      '**2.** Ben — avg 3.50 · 6 played · 1 X · 👑 2',
      '',
      'Not enough games: Cy (2)',
    ].join('\n'),
  );
});

test('formatLeaderboard with no games', () => {
  assert.equal(formatLeaderboard('week', { days: 0, rows: [] }), '**Wordle leaderboard: This week**\nNo games yet.');
});
