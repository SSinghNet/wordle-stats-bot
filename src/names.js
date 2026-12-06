import { nameKey } from './parser.js';

/** Every name a Discord user can show up under in a summary. */
export function namesOf(user, member) {
  return [user?.username, user?.globalName, member?.nickname, member?.displayName].filter(Boolean);
}

/** Candidates (`{id, names}`) whose names exactly match `name`, ignoring case and escapes. */
export function exactMatches(candidates, name) {
  const key = nameKey(name);
  return candidates.filter((c) => c.names.some((n) => nameKey(n) === key));
}

/**
 * ID for a plain name nobody in the server matches (for example, someone who left).
 * Their scores are kept; their roasts can't ping.
 */
export const placeholderId = (name) => placeholderForKey(nameKey(name));

/** The placeholder ID for a name that is already a name key. */
export const placeholderForKey = (key) => `name:${key}`;

export const isDiscordId = (id) => /^\d{15,25}$/.test(id ?? '');

const DAY_MS = 86_400_000;
/** How far back sightings count when resolving a summary's plain name. */
export const SIGHTING_WINDOW_MS = 7 * DAY_MS;
/** Messages newer than this may also be matched against current Discord names. */
export const FRESH_MS = 2 * DAY_MS;

/**
 * Who each plain name in a summary belonged to at `at`, from "is playing" sightings.
 * Names get reused (one person's old nickname can be someone else's username today), so
 * this goes by sightings near the summary, never by current names:
 *   1. Count each name's sightings per user in the window before `at`.
 *   2. Assign the strongest (name, user) pairs first; latest sighting breaks ties. A user
 *      gets one name per summary, and users in `exclude` (mentioned) get none.
 *   3. A name with nothing in the window takes its latest earlier sighting, if any.
 * @param {{nameKey: string, userId: string, seenAt: Date}[]} sightings
 * @param {string[]} keys name keys to resolve
 * @returns {Map<string, string>} nameKey -> userId, for the names it could resolve
 */
export function assignNames(sightings, keys, at, exclude = new Set()) {
  const end = at.getTime();
  const from = end - SIGHTING_WINDOW_MS;
  const wanted = new Set(keys);
  const pairs = new Map(); // `${key}\n${userId}` -> {key, userId, count, last, recent}
  for (const s of sightings) {
    const t = s.seenAt.getTime();
    if (!wanted.has(s.nameKey) || t > end) continue;
    const id = `${s.nameKey}\n${s.userId}`;
    const p = pairs.get(id) ?? { key: s.nameKey, userId: s.userId, count: 0, last: 0 };
    if (t >= from) p.count += 1;
    p.last = Math.max(p.last, t);
    pairs.set(id, p);
  }
  const ranked = [...pairs.values()].sort((a, b) => b.count - a.count || b.last - a.last);
  const taken = new Set(exclude);
  const out = new Map();
  for (const inWindow of [true, false]) {
    for (const p of ranked) {
      if ((p.count > 0) !== inWindow || out.has(p.key) || taken.has(p.userId)) continue;
      // A name seen in the window only falls back to older sightings if all its recent
      // users were taken.
      out.set(p.key, p.userId);
      taken.add(p.userId);
    }
  }
  return out;
}

/** When a Discord snowflake ID was created. */
export const snowflakeTime = (id) => new Date(Number((BigInt(id) >> 22n) + 1420070400000n));

/**
 * The user a placeholder player should merge into, or null. A placeholder exists because
 * nobody was seen playing under its name before its summaries. The first person seen
 * playing under that name within SIGHTING_WINDOW_MS after its last result is taken to be
 * them, by the same dated-sighting rule as `assignNames`, never by current names.
 * @param {{userId: string, seenAt: Date}} sighting a sighting of the placeholder's name
 * @param {Date} lastResultAt when the placeholder's latest summary was posted
 */
export function placeholderOwner(sighting, lastResultAt) {
  if (!isDiscordId(sighting.userId)) return null;
  const gap = sighting.seenAt.getTime() - lastResultAt.getTime();
  return gap > 0 && gap <= SIGHTING_WINDOW_MS ? sighting.userId : null;
}
