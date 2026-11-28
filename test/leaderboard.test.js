import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ActionRowBuilder, EmbedBuilder } from 'discord.js';
import {
  DEFAULT_STATE,
  LEADERBOARD_COLOR,
  LEGEND,
  PAGE_SIZE,
  SORTS,
  encodeId,
  leaderboardComponents,
  leaderboardEmbed,
  leaderboardMessage,
  parseId,
  sortRows,
  stateFromComponent,
  tableLines,
} from '../src/leaderboard.js';

const ANA = '111111111111111111';
const BEN = '222222222222222222';
const DEV = '444444444444444444';

const row = (fields) => ({ fails: 0, crowns: 0, best: 3, aces: 0, ...fields });

const fourPlayers = {
  days: 10,
  rows: [
    row({ user_id: ANA, name: 'Ana', avg_score: 3.2, played: 10, fails: 0, crowns: 4, best: 2, aces: 1 }),
    row({ user_id: BEN, name: 'Ben', avg_score: 3.5, played: 6, fails: 1, crowns: 2, best: 2, aces: 2 }),
    row({ user_id: 'name:cy', name: 'Cy', avg_score: 4.0, played: 5, fails: 0, crowns: 1, best: 3 }),
    row({ user_id: DEV, name: 'Dev', avg_score: 2.0, played: 2, fails: 0, crowns: 2, best: 1, aces: 1 }),
  ],
};

const footer = (days, sorted) => `${days} puzzles so far · sorted by ${sorted} · X counts as 7 · ${LEGEND}`;
const month = (fields = {}) => ({ ...DEFAULT_STATE, ...fields });
const lines = (board, state) => leaderboardEmbed(board, state).description.split('\n');

// Many players, for paging: P00 (best average) to P24; the last 3 have too few games.
const crowd = {
  days: 10,
  rows: Array.from({ length: 25 }, (_, n) =>
    row({
      user_id: String(100000000000000000n + BigInt(n)),
      name: `P${String(n).padStart(2, '0')}`,
      avg_score: 3 + n / 100,
      played: n < 22 ? 10 : 1,
    }),
  ),
};

test('the default view is an aligned table of regulars, then players with too few games', () => {
  assert.deepEqual(leaderboardEmbed(fourPlayers, month()), {
    title: 'Wordle leaderboard · This month',
    color: LEADERBOARD_COLOR,
    footer: { text: footer(10, 'average score') },
    description: [
      '`#   avg  gp  x  top`',
      `\`1  3.20  10  0    4\` 🥇 <@${ANA}>`,
      `\`2  3.50   6  1    2\` 🥈 <@${BEN}>`,
      '`3  4.00   5  0    1` 🥉 **Cy**',
      '',
      '**Not enough games** (fewer than 5)',
      `<@${DEV}> (2)`,
    ].join('\n'),
  });
});

test('showing everyone ranks every player and drops the "not enough games" list', () => {
  assert.deepEqual(lines(fourPlayers, month({ show: 'all' })), [
    '`#   avg  gp  x  top`',
    `\`1  2.00   2  0    2\` 🥇 <@${DEV}>`,
    `\`2  3.20  10  0    4\` 🥈 <@${ANA}>`,
    `\`3  3.50   6  1    2\` 🥉 <@${BEN}>`,
    '`4  4.00   5  0    1` **Cy**',
  ]);
});

test('the sorted-by column always comes right after the rank', () => {
  const wins = leaderboardEmbed(fourPlayers, month({ sort: 'wins', show: 'all' }));
  assert.deepEqual(wins.description.split('\n'), [
    '`#  win%   avg  gp  x  top`',
    `\`1  100%  3.20  10  0    4\` 🥇 <@${ANA}>`,
    '`2  100%  4.00   5  0    1` 🥈 **Cy**',
    `\`3  100%  2.00   2  0    2\` 🥉 <@${DEV}>`,
    `\`4   83%  3.50   6  1    2\` <@${BEN}>`,
  ]);
  assert.equal(wins.footer.text, footer(10, 'win rate'));

  const best = lines(fourPlayers, month({ sort: 'best', show: 'all' }));
  assert.equal(best[0], '`#  best   avg  gp  x  top`');
  assert.equal(best[1], `\`1   1/6  2.00   2  0    2\` 🥇 <@${DEV}>`);
  assert.equal(lines(fourPlayers, month({ sort: 'aces' }))[0], '`#  1-2   avg  gp  x  top`');
  assert.equal(lines(fourPlayers, month({ sort: 'crowns' }))[0], '`#  top   avg  gp  x`');
  assert.equal(lines(fourPlayers, month({ sort: 'played' }))[0], '`#  gp   avg  x  top`');
  assert.equal(lines(fourPlayers, month({ sort: 'fails' }))[0], '`#  x   avg  gp  top`');
});

test('table columns widen for 2-digit ranks and 3-digit counts', () => {
  const rows = [
    row({ user_id: ANA, name: 'Ana', avg_score: 3.456, played: 123, fails: 17, crowns: 45 }),
    row({ user_id: BEN, name: 'Ben', avg_score: 4, played: 9, fails: 0, crowns: 0, best: 7 }),
  ];
  assert.deepEqual(tableLines(rows, { firstRank: 9, sort: 'avg', order: 'n' }), [
    '`#    avg   gp   x  top`',
    `\`9   3.46  123  17   45\` <@${ANA}>`,
    `\`10  4.00    9   0    0\` <@${BEN}>`,
  ]);
  // Every code span on a page has the same width, header included.
  const table = tableLines(rows, { firstRank: 99, sort: 'best', order: 'n' });
  assert.equal(new Set(table.map((l) => l.split('`')[1].length)).size, 1);
  assert.ok(table[2].startsWith('`100     X'));
  // Code spans never start or end with a space, which Markdown would trim.
  for (const l of table) assert.match(l.split('`')[1], /^\S.*\S$/);
});

test('a medal goes only on the top 3 and only in the natural order', () => {
  const rows = fourPlayers.rows.slice(0, 1);
  assert.ok(tableLines(rows, { firstRank: 1, sort: 'avg', order: 'n' })[1].endsWith(`\` 🥇 <@${ANA}>`));
  assert.ok(tableLines(rows, { firstRank: 1, sort: 'avg', order: 'r' })[1].endsWith(`\` <@${ANA}>`));
  assert.ok(tableLines(rows, { firstRank: 4, sort: 'avg', order: 'n' })[1].endsWith(`\` <@${ANA}>`));
});

test('reversed views drop the medals and say so in the footer', () => {
  const embed = leaderboardEmbed(fourPlayers, month({ order: 'r' }));
  assert.equal(embed.description.split('\n')[1], '`1  4.00   5  0    1` **Cy**');
  assert.equal(embed.footer.text, footer(10, 'average score, reversed'));
});

test('sortRows: every sort has a direction and tie-breaks', () => {
  const names = (sort, order) => sortRows(fourPlayers.rows, sort, order).map((r) => r.name);
  assert.deepEqual(names('avg'), ['Dev', 'Ana', 'Ben', 'Cy']);
  assert.deepEqual(names('played'), ['Ana', 'Ben', 'Cy', 'Dev']);
  assert.deepEqual(names('wins'), ['Ana', 'Cy', 'Dev', 'Ben']);
  assert.deepEqual(names('crowns'), ['Ana', 'Dev', 'Ben', 'Cy']);
  assert.deepEqual(names('aces'), ['Ben', 'Dev', 'Ana', 'Cy']);
  assert.deepEqual(names('best'), ['Dev', 'Ana', 'Ben', 'Cy']);
  assert.deepEqual(names('fails'), ['Ana', 'Cy', 'Dev', 'Ben']);
  // Reversing flips the main key only: most X first, ties still by games played.
  assert.deepEqual(names('fails', 'r'), ['Ben', 'Ana', 'Cy', 'Dev']);
  // Full ties fall back to the name, so the order never depends on the query.
  const tied = [
    row({ user_id: '2', name: 'Bo', avg_score: 3, played: 1 }),
    row({ user_id: '1', name: 'Al', avg_score: 3, played: 1 }),
  ];
  assert.deepEqual(sortRows(tied, 'avg').map((r) => r.name), ['Al', 'Bo']);
});

test('pages hold 10 players, ranks continue, and the short list sits on the last page', () => {
  const first = lines(crowd, month());
  assert.equal(first.length, PAGE_SIZE + 1);
  assert.ok(first[1].includes('🥇'));
  assert.ok(!first.join('\n').includes('Not enough games'));

  const last = lines(crowd, month({ page: 2 }));
  assert.equal(last[0], '`#    avg  gp  x  top`');
  assert.ok(last[1].startsWith('`21  3.20  10'));
  assert.ok(last[2].startsWith('`22  3.21  10'));
  assert.equal(last[4], '**Not enough games** (fewer than 5)');
  assert.equal(last[5].split(', ').length, 3);
});

test('a page past the end is clamped to the last page', () => {
  assert.ok(lines(crowd, month({ page: 99 }))[1].startsWith('`21 '));
  const [, , nav] = leaderboardComponents(crowd, month({ page: 99 }));
  assert.equal(nav.components[1].label, '3 / 3');
});

test('components: period and sort selects, then paging, reverse and filter buttons', () => {
  const at = month({ page: 1 });
  const [period, sort, nav] = leaderboardComponents(crowd, at);

  assert.equal(period.components[0].custom_id, encodeId('period', at));
  assert.deepEqual(
    period.components[0].options.map((o) => [o.value, o.default]),
    [['week', false], ['month', true], ['year', false], ['all', false]],
  );
  assert.equal(sort.components[0].options.length, Object.keys(SORTS).length);
  assert.equal(sort.components[0].options.find((o) => o.default).value, 'avg');

  assert.deepEqual(
    nav.components.map((b) => [b.custom_id, b.label, b.disabled]),
    [
      ['lb:prev:month:avg:n:reg:0', '◀', false],
      ['lb:page:month:avg:n:reg:1', '2 / 3', true],
      ['lb:next:month:avg:n:reg:2', '▶', false],
      ['lb:order:month:avg:r:reg:0', '⇅ Reverse', false],
      ['lb:show:month:avg:n:all:0', 'Show everyone', false],
    ],
  );

  const ids = [period, sort, nav].flatMap((r) => r.components.map((c) => c.custom_id));
  assert.equal(new Set(ids).size, ids.length, 'customIds are unique within the message');
  assert.ok(ids.every((id) => id.length <= 100));
});

test('paging buttons are disabled at the ends', () => {
  const [, , first] = leaderboardComponents(crowd, month());
  assert.equal(first.components[0].disabled, true);
  assert.equal(first.components[2].disabled, false);
  const [, , only] = leaderboardComponents(fourPlayers, month({ show: 'all' }));
  assert.equal(only.components[0].disabled, true);
  assert.equal(only.components[2].disabled, true);
  assert.equal(only.components[4].label, 'Regulars only');
});

test('customIds round-trip through parseId', () => {
  const state = { period: 'year', sort: 'crowns', order: 'r', show: 'all', page: 7 };
  assert.deepEqual(parseId(encodeId('next', state)), { slot: 'next', state });
});

test('parseId rejects anything that is not a valid customId', () => {
  for (const bad of [
    undefined,
    '',
    'lb',
    'lb:next:month:avg:n:reg',
    'lb:next:month:avg:n:reg:1:extra',
    'xx:next:month:avg:n:reg:1',
    'lb:boom:month:avg:n:reg:1',
    'lb:next:decade:avg:n:reg:1',
    'lb:next:month:toString:n:reg:1',
    'lb:next:month:__proto__:n:reg:1',
    'lb:next:month:avg:x:reg:1',
    'lb:next:month:avg:n:some:1',
    'lb:next:month:avg:n:reg:-1',
    'lb:next:month:avg:n:reg:1.5',
    'lb:next:month:avg:n:reg:1000',
    `lb:next:month:avg:n:reg:${'1'.repeat(100)}`,
  ]) {
    assert.equal(parseId(bad), null, String(bad));
  }
});

test('stateFromComponent: buttons carry their target, selects replace one field and reset the page', () => {
  assert.deepEqual(stateFromComponent('lb:next:week:played:n:all:3'), {
    period: 'week',
    sort: 'played',
    order: 'n',
    show: 'all',
    page: 3,
  });
  assert.deepEqual(stateFromComponent('lb:period:week:played:r:all:3', ['year']), {
    period: 'year',
    sort: 'played',
    order: 'r',
    show: 'all',
    page: 0,
  });
  assert.equal(stateFromComponent('lb:sort:week:played:n:reg:2', ['fails']).sort, 'fails');
  assert.equal(stateFromComponent('lb:sort:week:played:n:reg:2', ['nope']), null);
  assert.equal(stateFromComponent('lb:period:week:played:n:reg:2', []), null);
  assert.equal(stateFromComponent('lb:period:week:played:n:reg:2', ['constructor']), null);
  assert.equal(stateFromComponent('garbage', ['week']), null);
});

test('no games yet still shows the controls', () => {
  const board = { days: 0, rows: [] };
  assert.deepEqual(leaderboardEmbed(board, month({ period: 'week' })), {
    title: 'Wordle leaderboard · This week',
    color: LEADERBOARD_COLOR,
    footer: { text: footer(0, 'average score') },
    description: 'No games yet.',
  });
  const [, , nav] = leaderboardComponents(board, month());
  assert.equal(nav.components[1].label, '1 / 1');
});

test('nobody has played enough', () => {
  const board = { days: 5, rows: [row({ user_id: ANA, name: 'Ana', avg_score: 3, played: 1, crowns: 1 })] };
  assert.equal(
    leaderboardEmbed(board, month()).description,
    `Nobody has played enough games yet.\n\n**Not enough games** (fewer than 3)\n<@${ANA}> (1)`,
  );
});

test('placeholder names are bold with markdown escaped', () => {
  const board = { days: 1, rows: [row({ user_id: 'name:a_b', name: 'a_b*', avg_score: 4, played: 1 })] };
  assert.ok(leaderboardEmbed(board, month()).description.endsWith('` 🥇 **a\\_b\\***'));
});

test('the "not enough games" list stays inside the embed description limit', () => {
  const rows = Array.from({ length: 400 }, (_, n) =>
    row({ user_id: String(100000000000000000n + BigInt(n)), name: `P${n}`, avg_score: 4, played: 1 }),
  );
  const { description } = leaderboardEmbed({ days: 10, rows }, month());
  assert.ok(description.length <= 4096);
  assert.match(description, /…and \d+ more$/);
});

test('leaderboardMessage never pings and its data is accepted by discord.js builders', () => {
  const message = leaderboardMessage(fourPlayers, month());
  assert.deepEqual(message.allowedMentions, { parse: [] });
  const json = (x) => JSON.parse(JSON.stringify(x));
  assert.deepEqual(json(new EmbedBuilder(message.embeds[0]).toJSON()), message.embeds[0]);
  for (const r of message.components) assert.deepEqual(json(new ActionRowBuilder(r).toJSON()), r);
});

test('long periods cap the regulars threshold at REGULAR_CAP games', () => {
  const rows = [
    { user_id: '111111111111111111', name: 'a', avg_score: 4, played: 25, fails: 0, crowns: 1, best: 3, aces: 0 },
    { user_id: '222222222222222222', name: 'b', avg_score: 4, played: 19, fails: 0, crowns: 1, best: 3, aces: 0 },
  ];
  const { embeds } = leaderboardMessage({ rows, days: 500 }, { ...DEFAULT_STATE, period: 'all' });
  const text = (embeds[0].data ?? embeds[0]).description;
  assert.match(text, /fewer than 20/);
  assert.match(text, /^`1 .*<@111111111111111111>$/m);
});
