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

/** Each Wordle summary covers yesterday's puzzle, in the group's timezone. */
export function puzzleDateFor(postedAt, timeZone) {
  return addDays(localDate(postedAt, timeZone), -1);
}

export const PERIODS = ['week', 'month', 'year', 'all'];

/** First puzzle date of a calendar period containing `today`. Weeks start on Monday. */
export function periodStart(period, today) {
  switch (period) {
    case 'week': {
      const dayOfWeek = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
      return addDays(today, -((dayOfWeek + 6) % 7));
    }
    case 'month':
      return `${today.slice(0, 7)}-01`;
    case 'year':
      return `${today.slice(0, 4)}-01-01`;
    case 'all':
      return '2021-01-01'; // before Wordle existed
    default:
      throw new Error(`Unknown period: ${period}`);
  }
}
