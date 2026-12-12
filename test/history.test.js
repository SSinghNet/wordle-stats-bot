import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ActionRowBuilder, EmbedBuilder } from 'discord.js';
import {
  HISTORY_PAGE_SIZE,
  clampPage,
  encodeHistoryId,
  historyComponents,
  historyEmbed,
  historyLines,
  historyMessage,
  parseHistoryId,
} from '../src/history.js';

const ANA = '111111111111111111';

test('customIds round-trip and reject anything else', () => {
  assert.equal(encodeHistoryId('next', ANA, 3), `hist:next:${ANA}:3`);
  assert.deepEqual(parseHistoryId(encodeHistoryId('next', ANA, 3)), { userId: ANA, page: 3 });
  for (const bad of [
    null,
    'hist:next:111111111111111111',
    'hist:jump:111111111111111111:1',
    'hist:next:name:cy:1',
    'hist:next:123:1',
    'hist:next:111111111111111111:-1',
    'hist:next:111111111111111111:10000',
    'lb:next:111111111111111111:1',
    `hist:next:${ANA}:1:extra`,
  ]) {
    assert.equal(parseHistoryId(bad), null, String(bad));
  }
});

test('clampPage', () => {
  assert.equal(clampPage(0, 0), 0);
  assert.equal(clampPage(5, 0), 0);
  assert.equal(clampPage(1, HISTORY_PAGE_SIZE), 0);
  assert.equal(clampPage(1, HISTORY_PAGE_SIZE + 1), 1);
  assert.equal(clampPage(99, 25), 2);
});

test('historyLines: date, score, place that day and a crown for the best', () => {
  assert.deepEqual(
    historyLines([
      { puzzle_date: '2026-12-10', score: 3, rank: 1, players: 6 },
      { puzzle_date: '2026-12-09', score: 7, rank: 5, players: 5 },
    ]),
    ['`2026-12-10` **3/6** · 1st of 6 👑', '`2026-12-09` **X/6** · 5th of 5'],
  );
});

test('historyEmbed: header with the game count, or no games', () => {
  const embed = historyEmbed(ANA, [{ puzzle_date: '2026-12-10', score: 4, rank: 2, players: 3 }], 1);
  assert.equal(embed.description, `<@${ANA}> · 1 game\n\n\`2026-12-10\` **4/6** · 2nd of 3`);
  assert.doesNotThrow(() => new EmbedBuilder(embed).toJSON());
  assert.equal(historyEmbed(ANA, [], 0).description, `<@${ANA}> has no games yet.`);
});

test('historyComponents: paging buttons only when there is more than one page', () => {
  assert.deepEqual(historyComponents(ANA, 0, HISTORY_PAGE_SIZE), []);
  const [rowData] = historyComponents(ANA, 1, 25);
  assert.deepEqual(
    rowData.components.map((b) => [b.custom_id, b.label, b.disabled]),
    [
      [`hist:prev:${ANA}:0`, '◀', false],
      [`hist:page:${ANA}:1`, '2 / 3', true],
      [`hist:next:${ANA}:2`, '▶', false],
    ],
  );
  const [first] = historyComponents(ANA, 0, 25);
  assert.equal(first.components[0].disabled, true);
  const [last] = historyComponents(ANA, 2, 25);
  assert.equal(last.components[2].disabled, true);
  assert.doesNotThrow(() => new ActionRowBuilder(rowData).toJSON());
});

test('historyMessage never pings', () => {
  assert.deepEqual(historyMessage(ANA, [], 0, 0).allowedMentions, { parse: [] });
});
