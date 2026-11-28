import { puzzleDateFor } from './dates.js';

// The Wordle app's daily summary, checked against 157 real summaries (Jun–Nov 2026):
//   **Your group is on a 160 day streak!** 🔥🔥🔥 Here are yesterday's results:
//   👑 4/6: <@111> <@222>
//   5/6: @baly \!\! <@333>
//   X/6: @saanv ✮
// Most players are <@id> mentions, but about half the summaries also list someone as a
// plain, markdown-escaped display name. Those are returned as `name` for ingest to resolve.
const HEADER = /results/i;
const RESULT_LINE = /(?:^|[^\d])([1-6X])\/6\**:\s*(.*)$/i;
const MENTION = /<@!?(\d{15,25})>/g;

/** Undoes Discord markdown escaping: "baly \!\!" -> "baly !!". */
export const unescapeMarkdown = (text) => text.replace(/\\(.)/g, '$1');

/** The key a display name is stored and looked up under. */
export const nameKey = (name) => unescapeMarkdown(name).normalize('NFC').trim().toLowerCase();

/** Plain "@name" players on a result line, after mentions are removed. */
function plainNames(rest) {
  const parts = rest.replace(MENTION, ' ').split(/(?:^|\s)@/);
  parts.shift(); // text before the first "@" (such as leftover "**") is never a name
  return parts.map((part) => unescapeMarkdown(part).trim()).filter(Boolean);
}

// When someone starts a game the Wordle app posts "kit \!\! is playing" (later edited to
// "was playing", and to "a and b were playing" as others join). The message carries the ID
// of the person who pressed "Play now!", so a one-name message ties that name, as it was
// that day, to a Discord ID. "were/are playing" messages list several people and are
// skipped: the presser isn't always the first name.
const PLAYING = /^(.+?) (?:is|was) playing$/s;

/**
 * Parses a one-player "is playing" message.
 * @param {{id: string, authorId: string, createdAt: Date, text: string, playerId?: string}} message
 *   `playerId` is the user from the message's interaction metadata.
 * @returns {{messageId: string, nameKey: string, userId: string, seenAt: Date} | null}
 */
export function parsePlaying(message, { wordleBotId }) {
  if (message.authorId !== wordleBotId || !message.playerId) return null;
  const match = message.text.trim().match(PLAYING);
  if (!match) return null;
  const key = nameKey(match[1]);
  if (!key) return null;
  return { messageId: message.id, nameKey: key, userId: message.playerId, seenAt: message.createdAt };
}

/** The text a summary can live in: the message body plus any embed descriptions. */
export function messageText(message) {
  const parts = [message.content ?? ''];
  for (const embed of message.embeds ?? []) {
    if (embed.description) parts.push(embed.description);
  }
  return parts.join('\n');
}

/**
 * Parses one Wordle summary.
 * @param {{id: string, authorId: string, createdAt: Date, text: string}} message
 * @returns {{messageId: string, puzzleDate: string,
 *   results: ({userId: string, score: number} | {name: string, score: number})[]} | null}
 *   null when the message isn't a summary. X is stored as 7. Each result has either a
 *   `userId` (a mention) or a `name` (plain text, unescaped) for ingest to resolve.
 */
export function parseSummary(message, { wordleBotId, timeZone }) {
  if (message.authorId !== wordleBotId || !HEADER.test(message.text)) return null;

  const results = [];
  const seen = new Set();
  const add = (key, result) => {
    if (seen.has(key)) return;
    seen.add(key);
    results.push(result);
  };

  for (const line of message.text.split('\n')) {
    const match = line.match(RESULT_LINE);
    if (!match) continue;
    const score = match[1].toUpperCase() === 'X' ? 7 : Number(match[1]);
    for (const [, userId] of match[2].matchAll(MENTION)) add(`id:${userId}`, { userId, score });
    for (const name of plainNames(match[2])) add(`name:${nameKey(name)}`, { name, score });
  }
  if (results.length === 0) return null;

  return {
    messageId: message.id,
    puzzleDate: puzzleDateFor(message.createdAt, timeZone),
    results,
  };
}
