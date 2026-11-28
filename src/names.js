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
export const placeholderId = (name) => `name:${nameKey(name)}`;

export const isDiscordId = (id) => /^\d{15,25}$/.test(id ?? '');
