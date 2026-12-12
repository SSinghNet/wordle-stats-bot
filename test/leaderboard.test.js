import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ActionRowBuilder, EmbedBuilder } from 'discord.js';
import { PERIODS as DATE_PERIODS } from '../src/dates.js';
import {
  DEFAULT_STATE,
  PERIODS,
  LEADERBOARD_COLOR,
  PAGE_SIZE,
  SORTS,
  encodeId,
  leaderboardComponents,
  leaderboardEmbed,
  leaderboardMessage,
  parseId,
  sortRows,
  rankedLines,
  regularRank,
  stateFromComponent,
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

const footer = (days, sorted) => `${days} puzzles so far · sorted by ${sorted} · X counts as 7`;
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

test('the default view ranks regulars, then lists players with too few games', () => {
  assert.deepEqual(leaderboardEmbed(fourPlayers, month()), {
    title: 'Wordle leaderboard · This month',
    color: LEADERBOARD_COLOR,
    footer: { text: footer(10, 'average score') },
    description: [
      `🥇 <@${ANA}> — **3.20 avg** · 10 played · 0 X · 👑 4`,
      `🥈 <@${BEN}> — **3.50 avg** · 6 played · 1 X · 👑 2`,
      '🥉 **Cy** — **4.00 avg** · 5 played · 0 X · 👑 1',
      '',
      '**Not enough games** (fewer than 5)',
      `<@${DEV}> (2)`,
    ].join('\n'),
  });
});

test('showing everyone ranks every player and drops the "not enough games" list', () => {
  assert.deepEqual(lines(fourPlayers, month({ show: 'all' })), [
    `🥇 <@${DEV}> — **2.00 avg** · 2 played · 0 X · 👑 2`,
    `🥈 <@${ANA}> — **3.20 avg** · 10 played · 0 X · 👑 4`,
    `🥉 <@${BEN}> — **3.50 avg** · 6 played · 1 X · 👑 2`,
    '**4.** **Cy** — **4.00 avg** · 5 played · 0 X · 👑 1',
  ]);
});

test('the sorted-by stat comes first, in bold', () => {
  const wins = leaderboardEmbed(fourPlayers, month({ sort: 'wins', show: 'all' }));
  assert.deepEqual(wins.description.split('\n'), [
    `🥇 <@${ANA}> — **100% wins** · 3.20 avg · 10 played · 0 X · 👑 4`,
    '🥈 **Cy** — **100% wins** · 4.00 avg · 5 played · 0 X · 👑 1',
    `🥉 <@${DEV}> — **100% wins** · 2.00 avg · 2 played · 0 X · 👑 2`,
    `**4.** <@${BEN}> — **83% wins** · 3.50 avg · 6 played · 1 X · 👑 2`,
  ]);
  assert.equal(wins.footer.text, footer(10, 'win rate'));

  assert.equal(lines(fourPlayers, month({ sort: 'best', show: 'all' }))[0], `🥇 <@${DEV}> — **best 1/6** · 2.00 avg · 2 played · 0 X · 👑 2`);
  assert.equal(lines(fourPlayers, month({ sort: 'aces' }))[0], `🥇 <@${BEN}> — **2 in 1–2** · 3.50 avg · 6 played · 1 X · 👑 2`);
  // A base stat that leads is not repeated later in the line.
  assert.equal(lines(fourPlayers, month({ sort: 'crowns' }))[0], `🥇 <@${ANA}> — **👑 4** · 3.20 avg · 10 played · 0 X`);
  assert.equal(lines(fourPlayers, month({ sort: 'played' }))[0], `🥇 <@${ANA}> — **10 played** · 3.20 avg · 0 X · 👑 4`);
  assert.equal(lines(fourPlayers, month({ sort: 'fails' }))[0], `🥇 <@${ANA}> — **0 X** · 3.20 avg · 10 played · 👑 4`);
});

test('rankedLines: ranks continue from firstRank and X shows for a best of 7', () => {
  const rows = [
    row({ user_id: ANA, name: 'Ana', avg_score: 3.456, played: 123, fails: 17, crowns: 45 }),
    row({ user_id: BEN, name: 'Ben', avg_score: 4, played: 9, fails: 0, crowns: 0, best: 7 }),
  ];
  assert.deepEqual(rankedLines(rows, { firstRank: 9, sort: 'avg', order: 'n' }), [
    `**9.** <@${ANA}> — **3.46 avg** · 123 played · 17 X · 👑 45`,
    `**10.** <@${BEN}> — **4.00 avg** · 9 played · 0 X · 👑 0`,
  ]);
  assert.deepEqual(rankedLines(rows, { firstRank: 99, sort: 'best', order: 'n' }), [
    `**99.** <@${ANA}> — **best 3/6** · 3.46 avg · 123 played · 17 X · 👑 45`,
    `**100.** <@${BEN}> — **best X** · 4.00 avg · 9 played · 0 X · 👑 0`,
  ]);
});

test('a medal goes only on the top 3 and only in the natural order', () => {
  const marker = (l) => l.split(' ')[0];
  assert.deepEqual(rankedLines(fourPlayers.rows, { firstRank: 1, sort: 'avg', order: 'n' }).map(marker), ['🥇', '🥈', '🥉', '**4.**']);
  assert.deepEqual(rankedLines(fourPlayers.rows, { firstRank: 1, sort: 'avg', order: 'r' }).map(marker), ['**1.**', '**2.**', '**3.**', '**4.**']);
  assert.equal(rankedLines(fourPlayers.rows.slice(0, 1), { firstRank: 4, sort: 'avg', order: 'n' })[0], `**4.** <@${ANA}> — **3.20 avg** · 10 played · 0 X · 👑 4`);
});

test('reversed views drop the medals and say so in the footer', () => {
  const embed = leaderboardEmbed(fourPlayers, month({ order: 'r' }));
  assert.equal(embed.description.split('\n')[0], '**1.** **Cy** — **4.00 avg** · 5 played · 0 X · 👑 1');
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
  assert.equal(first.length, PAGE_SIZE);
  assert.ok(first[0].startsWith('🥇 '));
  assert.ok(first[3].startsWith('**4.** '));
  assert.ok(!first.join('\n').includes('Not enough games'));

  const last = lines(crowd, month({ page: 2 }));
  assert.ok(last[0].startsWith('**21.** '));
  assert.ok(last[0].endsWith(' — **3.20 avg** · 10 played · 0 X · 👑 0'));
  assert.ok(last[1].startsWith('**22.** '));
  assert.ok(last[1].includes('**3.21 avg**'));
  assert.equal(last[3], '**Not enough games** (fewer than 5)');
  assert.equal(last[4].split(', ').length, 3);
});

test('a page past the end is clamped to the last page', () => {
  assert.ok(lines(crowd, month({ page: 99 }))[0].startsWith('**21.** '));
  const [, , nav] = leaderboardComponents(crowd, month({ page: 99 }));
  assert.equal(nav.components[1].label, '3 / 3');
});

test('components: period and sort selects, then paging, reverse and filter buttons', () => {
  const at = month({ page: 1 });
  const [period, sort, nav] = leaderboardComponents(crowd, at);

  assert.equal(period.components[0].custom_id, encodeId('period', at));
  assert.deepEqual(
    period.components[0].options.map((o) => [o.value, o.default]),
    [
      ['week', false], ['last7', false], ['month', true], ['last30', false],
      ['quarter', false], ['year', false], ['last365', false], ['all', false],
    ],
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
  assert.equal(leaderboardEmbed(board, month()).description, '🥇 **a\\_b\\*** — **4.00 avg** · 1 played · 0 X · 👑 0');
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
  assert.match(text, /^🥇 <@111111111111111111> — /m);
});

test('every leaderboard period has a start date', () => {
  assert.deepEqual(Object.keys(PERIODS), DATE_PERIODS);
});

test('regularRank: rank by average among regulars only', () => {
  // 10 puzzles: regulars need 5 games. Ana (3.2, 10 games), Ben (3.5, 6), Cy (4.0, 5); Dev has 2.
  assert.deepEqual(regularRank(fourPlayers, ANA), { rank: 1, total: 3, minGames: 5 });
  assert.deepEqual(regularRank(fourPlayers, 'name:cy'), { rank: 3, total: 3, minGames: 5 });
  assert.deepEqual(regularRank(fourPlayers, DEV), { rank: null, total: 3, minGames: 5 });
  assert.deepEqual(regularRank(fourPlayers, BEN, 'played'), { rank: 2, total: 3, minGames: 5 });
});
