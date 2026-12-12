const formatters = new Map();

function formatterFor(timeZone) {
  let fmt = formatters.get(timeZone);
  if (!fmt) {
    // en-CA formats dates as YYYY-MM-DD.
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(timeZone, fmt);
  }
  return fmt;
}

/** Calendar date ('YYYY-MM-DD') of an instant in an IANA timezone. */
export function localDate(instant, timeZone) {
  return formatterFor(timeZone).format(instant);
}

/** Adds whole days to a 'YYYY-MM-DD' date. */
export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const offsetFormatters = new Map();

/** Milliseconds the timezone is ahead of UTC at `instant` (negative west of UTC). */
function tzOffset(instant, timeZone) {
  let fmt = offsetFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    offsetFormatters.set(timeZone, fmt);
  }
  const p = Object.fromEntries(fmt.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The first local midnight in `timeZone` after `instant` (a Date), handling DST. */
export function nextLocalMidnight(instant, timeZone) {
  const [y, m, d] = addDays(localDate(instant, timeZone), 1).split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d);
  let guess = wall - tzOffset(wall, timeZone);
  guess = wall - tzOffset(guess, timeZone); // re-check the offset at the answer, for DST days
  return new Date(guess);
}

/** Each Wordle summary covers yesterday's puzzle, in the group's timezone. */
export function puzzleDateFor(postedAt, timeZone) {
  return addDays(localDate(postedAt, timeZone), -1);
}

export const PERIODS = ['week', 'last7', 'month', 'last30', 'quarter', 'year', 'last365', 'all'];

/**
 * First puzzle date of a period containing `today`. Calendar periods (week, month, quarter,
 * year) start on their first day; weeks start on Monday. Rolling periods (lastN) cover the N
 * puzzles before today, since each summary is for yesterday's puzzle.
 */
export function periodStart(period, today) {
  switch (period) {
    case 'week': {
      const dayOfWeek = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
      return addDays(today, -((dayOfWeek + 6) % 7));
    }
    case 'last7':
      return addDays(today, -7);
    case 'month':
      return `${today.slice(0, 7)}-01`;
    case 'last30':
      return addDays(today, -30);
    case 'quarter': {
      const month = Number(today.slice(5, 7));
      const first = month - ((month - 1) % 3);
      return `${today.slice(0, 4)}-${String(first).padStart(2, '0')}-01`;
    }
    case 'year':
      return `${today.slice(0, 4)}-01-01`;
    case 'last365':
      return addDays(today, -365);
    case 'all':
      return '2021-01-01'; // before Wordle existed
    default:
      throw new Error(`Unknown period: ${period}`);
  }
}
