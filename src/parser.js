import { puzzleDateFor } from './dates.js';

// The Wordle app's daily summary, e.g.
//   Your group is on a 12 day streak! 🔥 Here are yesterday's results:
//   👑 3/6: <@111> <@222>
//   4/6: <@333>
//   X/6: <@444>
// TODO: confirm against real summaries from the server (see docs/plan.md, Phase 3).
const HEADER = /results/i;
const RESULT_LINE = /(?:^|[^\d])([1-6X])\/6\**:\s*(.*)$/i;
const MENTION = /<@!?(\d{15,25})>/g;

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
 * @returns {{messageId: string, puzzleDate: string, results: {userId: string, score: number}[]} | null}
 *   null when the message isn't a summary. X is stored as 7.
 */
export function parseSummary(message, { wordleBotId, timeZone }) {
  if (message.authorId !== wordleBotId || !HEADER.test(message.text)) return null;

  const scores = new Map();
  for (const line of message.text.split('\n')) {
    const match = line.match(RESULT_LINE);
    if (!match) continue;
    const score = match[1].toUpperCase() === 'X' ? 7 : Number(match[1]);
    for (const [, userId] of match[2].matchAll(MENTION)) {
      if (!scores.has(userId)) scores.set(userId, score);
    }
  }
  if (scores.size === 0) return null;

  return {
    messageId: message.id,
    puzzleDate: puzzleDateFor(message.createdAt, timeZone),
    results: [...scores].map(([userId, score]) => ({ userId, score })),
  };
}
