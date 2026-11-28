import { advanceLastMessageId, getState, lookupNames, saveSummary } from './db.js';
import { log } from './log.js';
import { exactMatches, namesOf, placeholderId } from './names.js';
import { messageText, nameKey, parseSummary } from './parser.js';
import { planDailyRoasts } from './schedule.js';

const snowflakeOrder = (a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1);

/** Asks Discord for a server member whose name exactly matches. */
async function searchMember(guild, name) {
  if (!guild) return null;
  try {
    const found = await guild.members.search({ query: name, limit: 10 });
    const candidates = [...found.values()].map((m) => ({ member: m, id: m.id, names: namesOf(m.user, m) }));
    const matches = exactMatches(candidates, name);
    return matches.length === 1 ? matches[0].member : null;
  } catch (err) {
    log.warn(`Member search for "${name}" failed: ${err.message}`);
    return null;
  }
}

/**
 * Turns parsed results into {userId, score}. Mentions are used as they are. A plain name
 * is matched, in order, against: names of people mentioned in the same message, names
 * remembered in player_names, then Discord's member search. If nothing matches, the score
 * is kept under a name-only placeholder player.
 */
export async function resolveResults(summary, message, pool) {
  const names = new Map(); // userId -> display name
  const aliases = new Map(); // nameKey -> userId

  const remember = (id, user, member) => {
    names.set(id, member?.displayName ?? user.globalName ?? user.username);
    for (const n of namesOf(user, member)) aliases.set(nameKey(n), id);
  };
  for (const [id, user] of message.mentions.users) {
    remember(id, user, message.mentions.members?.get(id));
  }

  const plain = summary.results.filter((r) => r.name);
  const known = await lookupNames(pool, plain.map((r) => nameKey(r.name)));

  const results = [];
  const used = new Set();
  for (const r of summary.results) {
    let userId = r.userId;
    if (!userId) {
      const key = nameKey(r.name);
      userId = aliases.get(key) ?? known.get(key);
      if (!userId) {
        const member = await searchMember(message.guild, r.name);
        if (member) {
          userId = member.id;
          remember(member.id, member.user, member);
        }
      }
      if (!userId) {
        userId = placeholderId(r.name);
        log.warn(`No server member matches "${r.name}"; keeping their score as ${userId}`);
      } else {
        aliases.set(key, userId);
      }
      if (!names.has(userId)) names.set(userId, r.name);
    }
    if (used.has(userId)) continue; // listed twice (mention and name): keep the first
    used.add(userId);
    results.push({ userId, score: r.score });
  }

  // Only remember names for players in this summary (player_names references players).
  const summaryAliases = new Map([...aliases].filter(([key, id]) => used.has(id) && key));
  return { results, names, aliases: summaryAliases };
}

/**
 * Handles one message from the Wordle channel: saves a summary's results and
 * schedules its daily roasts. Safe to call twice for the same message.
 */
export async function handleChannelMessage(
  message,
  { pool, config, now = new Date() },
  { advance = true } = {},
) {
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
    const { results, names, aliases } = await resolveResults(summary, message, pool);
    const dailyRoasts = planDailyRoasts(
      results.map((r) => r.userId),
      message.createdAt,
      now,
      config.timeZone,
    );
    const { inserted, scheduled } = await saveSummary(pool, {
      summary: { ...summary, results },
      names,
      aliases,
      dailyRoasts,
    });
    log.info(
      `Summary ${summary.messageId} for ${summary.puzzleDate}: ${inserted} new results, ${scheduled} roasts scheduled`,
    );
  }

  if (advance) await advanceLastMessageId(pool, message.id);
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
      await handleChannelMessage(message, ctx, { advance: false });
    }
    seen += messages.length;
    after = messages.at(-1).id;
    // One progress write per batch: a restart redoes at most 100 messages, all idempotent.
    await advanceLastMessageId(ctx.pool, after);
    if (seen % 5000 === 0) log.info(`Catch-up: ${seen} messages read so far`);
  }

  log.info(`Catch-up done: read ${seen} messages`);
}
