import { isDiscordId } from './names.js';

/**
 * /leaderboard is stateless: every component's customId carries the full view it leads to,
 * so clicks keep working after a restart and nothing is kept in memory.
 *
 *   lb:<slot>:<period>:<sort>:<order>:<show>:<page>
 *
 * slot  which component (customIds must be unique within a message)
 * order n = natural (best first), r = reversed
 * show  reg = regulars only, all = everyone
 * page  0-based; clamped to the last page when rendering
 */

export const PERIODS = {
  week: 'This week',
  month: 'This month',
  year: 'This year',
  all: 'All time',
};

/** Each sort lists its keys in order; 1 = ascending, -1 = descending. The first key is the column shown right after the rank. */
export const SORTS = {
  avg: { label: 'Average score', by: [['avg', 1], ['played', -1]] },
  played: { label: 'Games played', by: [['played', -1], ['avg', 1]] },
  wins: { label: 'Win rate', by: [['winRate', -1], ['played', -1], ['avg', 1]] },
  crowns: { label: 'Crowns (best of the day)', by: [['crowns', -1], ['avg', 1]] },
  aces: { label: 'Solved in 1 or 2', by: [['aces', -1], ['avg', 1]] },
  best: { label: 'Best score', by: [['best', 1], ['avg', 1]] },
  fails: { label: 'Fewest X', by: [['fails', 1], ['played', -1], ['avg', 1]] },
};

const ORDERS = ['n', 'r'];
const SHOWS = ['reg', 'all'];
const SLOTS = ['period', 'sort', 'prev', 'page', 'next', 'order', 'show'];
const MAX_PAGE = 999;

export const PAGE_SIZE = 10;
export const REGULAR_CAP = 20; // games that always count as regular
export const LEADERBOARD_COLOR = 0x6aaa64;
export const DEFAULT_STATE = { period: 'month', sort: 'avg', order: 'n', show: 'reg', page: 0 };

const DESCRIPTION_LIMIT = 4096;
const MEDALS = ['🥇', '🥈', '🥉'];
const own = (obj, key) => Object.hasOwn(obj, key);

export const encodeId = (slot, { period, sort, order, show, page }) =>
  ['lb', slot, period, sort, order, show, page].join(':');

/** Parses a customId (user-supplied, so validated strictly). Returns null when it isn't a valid one. */
export function parseId(customId) {
  if (typeof customId !== 'string' || customId.length > 100) return null;
  const parts = customId.split(':');
  if (parts.length !== 7 || parts[0] !== 'lb') return null;
  const [, slot, period, sort, order, show, page] = parts;
  if (!SLOTS.includes(slot) || !own(PERIODS, period) || !own(SORTS, sort)) return null;
  if (!ORDERS.includes(order) || !SHOWS.includes(show) || !/^\d{1,3}$/.test(page)) return null;
  return { slot, state: { period, sort, order, show, page: Number(page) } };
}

/**
 * The view a component interaction asks for. Buttons carry their target state; a select
 * carries the current state and its chosen value replaces one field (back to page 1).
 * Returns null for anything invalid.
 */
export function stateFromComponent(customId, values = []) {
  const parsed = parseId(customId);
  if (!parsed) return null;
  const { slot, state } = parsed;
  if (slot === 'period' || slot === 'sort') {
    const value = values[0];
    const valid = slot === 'period' ? own(PERIODS, value) : own(SORTS, value);
    return valid ? { ...state, [slot]: value, page: 0 } : null;
  }
  return state;
}

const winRate = (r) => (r.played === 0 ? 0 : (r.played - r.fails) / r.played);

const STAT = {
  avg: (r) => r.avg_score,
  played: (r) => r.played,
  winRate,
  crowns: (r) => r.crowns,
  aces: (r) => r.aces,
  best: (r) => r.best,
  fails: (r) => r.fails,
};

/** Sorts by the chosen keys. Reversing flips only the main key; tie-breaks stay as they are. */
export function sortRows(rows, sort, order = 'n') {
  const [[firstKey, firstDir], ...rest] = SORTS[sort].by;
  const keys = [[firstKey, order === 'r' ? -firstDir : firstDir], ...rest];
  return [...rows].sort((a, b) => {
    for (const [key, dir] of keys) {
      const diff = STAT[key](a) - STAT[key](b);
      if (diff !== 0) return diff * dir;
    }
    return String(a.name).localeCompare(String(b.name)) || String(a.user_id).localeCompare(String(b.user_id));
  });
}

const escapeMarkdown = (text) => String(text).replace(/[\\*_~`|>]/g, '\\$&');

/** A real player is linked as `<@id>` (renders as a name, never pings); a placeholder is bold. */
const playerLabel = (row) => (isDiscordId(row.user_id) ? `<@${row.user_id}>` : `**${escapeMarkdown(row.name)}**`);

const scoreText = (score) => (score === 7 ? 'X' : `${score}/6`);

/** Table columns: header and cell text. Cells hold only ASCII so they line up in monospace. */
const COLUMNS = {
  avg: { head: 'avg', cell: (r) => r.avg_score.toFixed(2) },
  played: { head: 'gp', cell: (r) => String(r.played) },
  fails: { head: 'x', cell: (r) => String(r.fails) },
  crowns: { head: 'top', cell: (r) => String(r.crowns) },
  winRate: { head: 'win%', cell: (r) => `${Math.round(winRate(r) * 100)}%` },
  aces: { head: '1-2', cell: (r) => String(r.aces) },
  best: { head: 'best', cell: (r) => scoreText(r.best) },
};
const BASE_COLUMNS = ['avg', 'played', 'fails', 'crowns'];
export const LEGEND = 'gp games · x fails · top days with the best score';

/**
 * The ranked rows as an aligned table. Discord has no tables and `<@id>` doesn't render in
 * code, so each line is a padded inline-code cell run, then the medal and the linked name.
 * The sorted-by column always comes right after the rank. Widths fit the widest cell.
 */
export function tableLines(rows, { firstRank, sort, order }) {
  const lead = SORTS[sort].by[0][0];
  const keys = [lead, ...BASE_COLUMNS.filter((k) => k !== lead)];
  const ranks = rows.map((_, i) => String(firstRank + i));
  const columns = [
    { head: '#', cells: ranks, align: 'left' },
    ...keys.map((k) => ({ head: COLUMNS[k].head, cells: rows.map(COLUMNS[k].cell), align: 'right' })),
  ];
  for (const c of columns) c.width = Math.max(c.head.length, ...c.cells.map((x) => x.length));
  const pad = (c, text) => (c.align === 'left' ? text.padEnd(c.width) : text.padStart(c.width));
  const line = (texts) => `\`${columns.map((c, i) => pad(c, texts[i])).join('  ')}\``;

  const header = line(columns.map((c) => c.head));
  const body = rows.map((r, i) => {
    const rank = firstRank + i;
    const medal = order === 'n' && rank <= 3 ? `${MEDALS[rank - 1]} ` : '';
    return `${line(columns.map((c) => c.cells[i]))} ${medal}${playerLabel(r)}`;
  });
  return [header, ...body];
}

/** Joins as many items as fit in `budget` characters, ending with "…and N more" when some are left out. */
function fitItems(items, separator, budget) {
  for (let kept = items.length; kept >= 0; kept--) {
    const shown = items.slice(0, kept);
    if (kept < items.length) shown.push(`…and ${items.length - kept} more`);
    const text = shown.join(separator);
    if (text.length <= budget) return text;
  }
  return '';
}

/** Splits the board into the listed (sorted) players and, for regulars only, those with too few games. */
function arrange({ rows, days }, state) {
  // A regular plays half the period's puzzles, capped so long periods (year, all time)
  // still rank everyone who plays a lot.
  const minGames = Math.min(Math.ceil(days / 2), REGULAR_CAP);
  const regularsOnly = state.show === 'reg';
  const listed = sortRows(regularsOnly ? rows.filter((r) => r.played >= minGames) : rows, state.sort, state.order);
  const tooFew = regularsOnly ? sortRows(rows.filter((r) => r.played < minGames), 'played') : [];
  const pages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const page = Math.min(Math.max(0, state.page), pages - 1);
  return { listed, tooFew, minGames, pages, page };
}

/** Embed data for `new EmbedBuilder(data)`. */
export function leaderboardEmbed(board, state) {
  const { listed, tooFew, minGames, pages, page } = arrange(board, state);
  const order = state.order === 'r' ? ', reversed' : '';
  const embed = {
    title: `Wordle leaderboard · ${PERIODS[state.period]}`,
    color: LEADERBOARD_COLOR,
    footer: {
      text: [
        `${board.days} puzzle${board.days === 1 ? '' : 's'} so far`,
        `sorted by ${SORTS[state.sort].label.toLowerCase()}${order}`,
        'X counts as 7',
        LEGEND,
      ].join(' · '),
    },
  };
  if (board.rows.length === 0) return { ...embed, description: 'No games yet.' };

  const start = page * PAGE_SIZE;
  const shown = listed.slice(start, start + PAGE_SIZE);
  let description =
    shown.length > 0
      ? tableLines(shown, { firstRank: start + 1, sort: state.sort, order: state.order }).join('\n')
      : 'Nobody has played enough games yet.';

  // The "not enough games" list goes on the last page only.
  if (tooFew.length > 0 && page === pages - 1) {
    const prefix = `${description}\n\n**Not enough games** (fewer than ${minGames})\n`;
    const names = tooFew.map((r) => `${playerLabel(r)} (${r.played})`);
    description = prefix + fitItems(names, ', ', DESCRIPTION_LIMIT - prefix.length);
  }
  return { ...embed, description };
}

const select = (customId, placeholder, choices, current) => ({
  type: 1,
  components: [
    {
      type: 3,
      custom_id: customId,
      placeholder,
      options: Object.entries(choices).map(([value, label]) => ({ label, value, default: value === current })),
    },
  ],
});

const button = (customId, label, disabled = false) => ({ type: 2, style: 2, custom_id: customId, label, disabled });

/** Component rows (raw API data): period select, sort select, then paging, order and filter buttons. */
export function leaderboardComponents(board, state) {
  const { pages, page } = arrange(board, state);
  const at = { ...state, page };
  const sortLabels = Object.fromEntries(Object.entries(SORTS).map(([k, s]) => [k, s.label]));
  return [
    select(encodeId('period', at), 'Period', PERIODS, state.period),
    select(encodeId('sort', at), 'Sort by', sortLabels, state.sort),
    {
      type: 1,
      components: [
        button(encodeId('prev', { ...at, page: Math.max(0, page - 1) }), '◀', page === 0),
        button(encodeId('page', at), `${page + 1} / ${pages}`, true),
        button(encodeId('next', { ...at, page: Math.min(MAX_PAGE, page + 1) }), '▶', page >= pages - 1),
        button(encodeId('order', { ...at, order: state.order === 'n' ? 'r' : 'n', page: 0 }), '⇅ Reverse'),
        button(
          encodeId('show', { ...at, show: state.show === 'reg' ? 'all' : 'reg', page: 0 }),
          state.show === 'reg' ? 'Show everyone' : 'Regulars only',
        ),
      ],
    },
  ];
}

/** The whole reply or update, minus the EmbedBuilder wrap. Never pings anyone. */
export function leaderboardMessage(board, state) {
  return {
    embeds: [leaderboardEmbed(board, state)],
    components: leaderboardComponents(board, state),
    allowedMentions: { parse: [] },
  };
}
