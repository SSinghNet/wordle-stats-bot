import { advanceLastMessageId, getState, saveSummary } from './db.js';
import { log } from './log.js';
import { messageText, parseSummary } from './parser.js';
import { planDailyRoasts } from './schedule.js';

const snowflakeOrder = (a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1);

function displayNames(message) {
  const names = new Map();
  for (const [id, user] of message.mentions.users) {
    const member = message.mentions.members?.get(id);
    names.set(id, member?.displayName ?? user.globalName ?? user.username);
  }
  return names;
}

/**
 * Handles one message from the Wordle channel: saves a summary's results and
 * schedules its daily roasts. Safe to call twice for the same message.
 */
export async function handleChannelMessage(message, { pool, config, now = new Date() }) {
  const summary = parseSummary(
    {
      id: message.id,
      authorId: message.author.id,
      createdAt: message.createdAt,
      text: messageText(message),
    },
    { wordleBotId: config.wordleBotId, timeZone: config.timeZone },
  );

  if (summary) {
    const dailyRoasts = planDailyRoasts(
      summary.results.map((r) => r.userId),
      message.createdAt,
      now,
    );
    const { inserted, scheduled } = await saveSummary(pool, {
      summary,
      names: displayNames(message),
      dailyRoasts,
    });
    log.info(
      `Summary ${summary.messageId} for ${summary.puzzleDate}: ${inserted} new results, ${scheduled} roasts scheduled`,
    );
  }

  await advanceLastMessageId(pool, message.id);
}

/**
 * Reads every message posted since last_message_id, oldest first.
 * On the very first start that's the channel's whole history (the backfill).
 */
export async function catchUp(channel, ctx) {
  let after = (await getState(ctx.pool, 'last_message_id')) ?? '0';
  let seen = 0;

  for (;;) {
    const batch = await channel.messages.fetch({ after, limit: 100, cache: false });
    if (batch.size === 0) break;

    const messages = [...batch.values()].sort(snowflakeOrder);
    for (const message of messages) {
      await handleChannelMessage(message, ctx);
    }
    seen += messages.length;
    after = messages.at(-1).id;
  }

  log.info(`Catch-up done: read ${seen} messages`);
}
