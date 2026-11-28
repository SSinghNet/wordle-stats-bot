import assert from 'node:assert/strict';
import { test } from 'node:test';
import { messageText, nameKey, parsePlaying, parseSummary, unescapeMarkdown } from '../src/parser.js';

// Samples in the exact shape of the server's real summaries, with made-up names and IDs.
const BOT = '1211781489931452447';
const opts = { wordleBotId: BOT, timeZone: 'America/New_York' };
// 2026-11-20 14:00 UTC = 09:00 in New York, so the puzzle is 2026-11-19.
const createdAt = new Date('2026-11-20T14:00:00Z');

const summary = (text, extra = {}) => ({ id: '900', authorId: BOT, createdAt, text, ...extra });

test('parses scores, ties and an X', () => {
  const parsed = parseSummary(
    summary(
      [
        "**Your group is on a 12 day streak!** 🔥 Here are yesterday's results:",
        '👑 3/6: <@111111111111111111> <@222222222222222222>',
        '4/6: <@333333333333333333>',
        'X/6: <@444444444444444444>',
      ].join('\n'),
    ),
    opts,
  );
  assert.deepEqual(parsed, {
    messageId: '900',
    puzzleDate: '2026-11-19',
    results: [
      { userId: '111111111111111111', score: 3 },
      { userId: '222222222222222222', score: 3 },
      { userId: '333333333333333333', score: 4 },
      { userId: '444444444444444444', score: 7 },
    ],
  });
});

test('parses a single player and nickname mentions', () => {
  const parsed = parseSummary(
    summary("Here are yesterday's results:\n👑 2/6: <@!555555555555555555>"),
    opts,
  );
  assert.deepEqual(parsed.results, [{ userId: '555555555555555555', score: 2 }]);
});

test('handles bold score markers', () => {
  const parsed = parseSummary(
    summary("Here are yesterday's results:\n**👑 1/6:** <@666666666666666666>"),
    opts,
  );
  assert.deepEqual(parsed.results, [{ userId: '666666666666666666', score: 1 }]);
});

test('returns plain, markdown-escaped names alongside mentions', () => {
  const parsed = parseSummary(
    summary(
      [
        "**Your group is on a 160 day streak!** 🔥🔥🔥 Here are yesterday's results:",
        '👑 4/6: @kit \\!\\! <@111111111111111111>',
        '5/6: <@222222222222222222> @léo \\(fr\\)',
        'X/6: @sam ✮',
        '6/6: @we r so back🐴 @Kit \\!\\!',
      ].join('\n'),
    ),
    opts,
  );
  assert.deepEqual(parsed.results, [
    { userId: '111111111111111111', score: 4 },
    { name: 'kit !!', score: 4 },
    { userId: '222222222222222222', score: 5 },
    { name: 'léo (fr)', score: 5 },
    { name: 'sam ✮', score: 7 },
    { name: 'we r so back🐴', score: 6 },
    // "Kit !!" is the same name as "kit !!" ignoring case, so it's only counted once.
  ]);
});

test('nameKey and unescapeMarkdown', () => {
  assert.equal(unescapeMarkdown('baly \\!\\! \\(fr\\)'), 'baly !! (fr)');
  assert.equal(nameKey('  Léo \\(FR\\) '), 'léo (fr)');
});

test('ignores messages from anyone but the Wordle app', () => {
  const text = "Here are yesterday's results:\n3/6: <@111111111111111111>";
  assert.equal(parseSummary(summary(text, { authorId: '42' }), opts), null);
});

test('ignores Wordle app messages that are not summaries', () => {
  assert.equal(parseSummary(summary('Someone is playing Wordle!'), opts), null);
  assert.equal(parseSummary(summary("Here are yesterday's results:\nnobody played"), opts), null);
});

test('puzzle date follows the group timezone, not UTC', () => {
  // 03:30 UTC on Nov 20 is still Nov 19 in New York, so the puzzle is Nov 18.
  const late = new Date('2026-11-20T03:30:00Z');
  const parsed = parseSummary(
    summary("Here are yesterday's results:\n3/6: <@111111111111111111>", { createdAt: late }),
    opts,
  );
  assert.equal(parsed.puzzleDate, '2026-11-18');
});

test('messageText includes embed descriptions', () => {
  const text = messageText({ content: 'hello', embeds: [{ description: '3/6: <@1>' }, {}] });
  assert.equal(text, 'hello\n3/6: <@1>');
});

const playing = (text, extra = {}) => ({
  id: '800',
  authorId: BOT,
  createdAt,
  text,
  playerId: '111111111111111111',
  ...extra,
});

test('parsePlaying ties a one-player message to the player who started it', () => {
  assert.deepEqual(parsePlaying(playing('kit \\!\\! was playing'), opts), {
    messageId: '800',
    nameKey: 'kit !!',
    userId: '111111111111111111',
    seenAt: createdAt,
  });
  assert.equal(parsePlaying(playing('Léo \\(fr\\) is playing'), opts).nameKey, 'léo (fr)');
  // A name can contain "and" or a comma; "was" still means one player.
  assert.equal(parsePlaying(playing('salt, and pepper was playing'), opts).nameKey, 'salt, and pepper');
});

test('parsePlaying skips multi-player messages and anything without a player ID', () => {
  assert.equal(parsePlaying(playing('kit and sam were playing'), opts), null);
  assert.equal(parsePlaying(playing('kit and 2 others are playing'), opts), null);
  assert.equal(parsePlaying(playing('kit was playing', { playerId: undefined }), opts), null);
  assert.equal(parsePlaying(playing('kit was playing', { authorId: '42' }), opts), null);
  assert.equal(parsePlaying(playing("Here are yesterday's results:\n3/6: <@1>"), opts), null);
});
