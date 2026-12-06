import {
  advanceLastMessageId,
  getState,
  lastResultMessageId,
  mergePlaceholder,
  resetIngestIfOutdated,
  saveSighting,
  saveSummary,
  sightingsOf,
} from './db.js';
import { log } from './log.js';
import {
  assignNames,
  exactMatches,
  FRESH_MS,
  namesOf,
  placeholderForKey,
  placeholderId,
  placeholderOwner,
  snowflakeTime,
} from './names.js';
import { messageText, nameKey, parsePlaying, parseSummary } from './parser.js';
import { planDailyRoasts } from './schedule.js';

/**
 * Bump this when matching rules change in a way that should re-read the whole channel:
 * the next start clears derived results and runs catch-up from the beginning.
 * 2: plain names resolved from dated "is playing" sightings.
 */
export const INGEST_VERSION = 2;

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
 * Turns parsed results into {userId, score}. Mentions are used as they are. Plain names
 * are matched by ID, never by today's names: each goes to the user seen playing under that
 * name around the time of the summary (`assignNames`). Only a fresh summary (a live one,
 * or one from the last two days) with no sighting falls back to current names: people
 * mentioned in the same message, then Discord's member search. Anything still unmatched is
 * kept under a name-only placeholder player.
 */
export async function resolveResults(summary, message, pool, now = new Date()) {
  const names = new Map(); // userId -> display name
  const plain = summary.results.filter((r) => r.name);
  const mentioned = new Set(summary.results.filter((r) => r.userId).map((r) => r.userId));

  const keys = [...new Set(plain.map((r) => nameKey(r.name)))];
  const sightings = await sightingsOf(pool, keys, message.createdAt);
  const seen = assignNames(sightings, keys, message.createdAt, mentioned);

  const fresh = now.getTime() - message.createdAt.getTime() < FRESH_MS;
  const current = new Map(); // nameKey -> userId, from current Discord names
  for (const [id, user] of message.mentions.users) {
    const member = message.mentions.members?.get(id);
    names.set(id, member?.displayName ?? user.globalName ?? user.username);
    for (const n of namesOf(user, member)) current.set(nameKey(n), id);
  }

  const results = [];
  const used = new Set();
  for (const r of summary.results) {
    let userId = r.userId;
    if (!userId) {
      const key = nameKey(r.name);
      userId = seen.get(key);
      if (!userId && fresh) {
        userId = current.get(key) ?? (await searchMember(message.guild, r.name))?.id;
      }
      if (!userId) {
        userId = placeholderId(r.name);
        log.warn(`No sighting or member matches "${r.name}"; keeping their score as ${userId}`);
      }
      // The name from the summary is what they went by that day.
      if (!names.has(userId)) names.set(userId, r.name);
    }
    if (used.has(userId)) continue; // listed twice (mention and name): keep the first
    used.add(userId);
    results.push({ userId, score: r.score });
  }

  return { results, names };
}

/** Merges the placeholder for a sighted name into the sighted user, if it's theirs. */
async function mergeSightedPlaceholder(pool, sighting) {
  const placeholder = placeholderForKey(sighting.nameKey);
  const lastMessageId = await lastResultMessageId(pool, placeholder);
  if (!lastMessageId) return;
  const userId = placeholderOwner(sighting, snowflakeTime(lastMessageId));
  if (userId && (await mergePlaceholder(pool, placeholder, userId))) {
    log.info(`Merged placeholder ${placeholder} into ${userId}`);
  }
}

/**
 * Handles one message from the Wordle channel: records a one-player "is playing" sighting,
 * or saves a summary's results and schedules its daily roasts. Safe to call twice for the same message.
 */
export async function handleChannelMessage(
  message,
  { pool, config, now = new Date() },
  { advance = true } = {},
) {
  const parsed = {
    id: message.id,
    authorId: message.author.id,
    createdAt: message.createdAt,
    text: messageText(message),
    playerId: message.interactionMetadata?.user?.id ?? message.interaction?.user?.id,
  };

  const sighting = parsePlaying(parsed, { wordleBotId: config.wordleBotId });
  if (sighting) {
    await saveSighting(pool, sighting);
    await mergeSightedPlaceholder(pool, sighting);
  }

  const summary = parseSummary(parsed, { wordleBotId: config.wordleBotId, timeZone: config.timeZone });
  if (summary) {
    const { results, names } = await resolveResults(summary, message, pool, now);
    const dailyRoasts = planDailyRoasts(
      results.map((r) => r.userId),
      message.createdAt,
      now,
      config.timeZone,
    );
    const { inserted, scheduled } = await saveSummary(pool, {
      summary: { ...summary, results },
      names,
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
  if (await resetIngestIfOutdated(ctx.pool, INGEST_VERSION)) {
    log.warn(`Ingest rules changed (v${INGEST_VERSION}): rebuilding results from the whole channel`);
  }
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
