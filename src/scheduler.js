import {
  claimDueRoast,
  careerStanding,
  crownCount,
  dayScores,
  deferRoast,
  ensureGeneralPlan,
  getPlayerName,
  groupAverage,
  markRoastFailed,
  markRoastPosted,
  pickRandomPlayer,
  playerHistory,
  recentRoastBodies,
  resultMessageId,
} from './db.js';
import { complete, rateLimitDelay } from './groq.js';
import { log } from './log.js';
import {
  dailyRoastMessages,
  allowsEmojis,
  generalRoastMessages,
  roastMessage,
  sanitizeRoast,
} from './roast.js';
import { planGeneralRoasts } from './schedule.js';
import { careerSentiment, careerStats, dailySentiment, dailyStats } from './stats.js';

const TICK_MS = 60_000;
const MAX_POSTS_PER_TICK = 3;

async function writeRoast(row, { pool, groq, config }) {
  const recent = await recentRoastBodies(pool);

  if (row.kind === 'daily') {
    const [name, history, scores, summaryId] = await Promise.all([
      getPlayerName(pool, row.user_id),
      playerHistory(pool, row.user_id),
      dayScores(pool, row.puzzle_date),
      resultMessageId(pool, row.user_id, row.puzzle_date),
    ]);
    const stats = dailyStats(row.user_id, history, scores, row.puzzle_date);
    if (!stats) throw new Error(`No result for ${row.user_id} on ${row.puzzle_date}`);
    const level = dailySentiment(stats);
    const text = await complete(groq, config.groqModel, dailyRoastMessages(stats, recent, level));
    // Discord replies only work within one channel, so reply only when roasts go where summaries do.
    const replyTo = config.postChannelId === config.channelId ? summaryId : null;
    return { userId: row.user_id, name, level, replyTo, body: sanitizeRoast(text, { emojis: allowsEmojis(level) }) };
  }

  // General post: the player is picked now, uniformly from everyone who has played.
  const player = await pickRandomPlayer(pool);
  if (!player) throw new Error('No players yet');
  const [history, crowns, average, standing] = await Promise.all([
    playerHistory(pool, player.user_id),
    crownCount(pool, player.user_id),
    groupAverage(pool),
    careerStanding(pool, player.user_id),
  ]);
  const stats = careerStats(player.user_id, history, crowns, average);
  const level = careerSentiment(stats);
  const text = await complete(groq, config.groqModel, generalRoastMessages(standing, recent, level));
  return { userId: player.user_id, name: player.name, level, body: sanitizeRoast(text, { emojis: allowsEmojis(level) }) };
}

/** Posts one roast. Returns false if Groq rate-limited us, so the tick should stop. */
async function postRoast(row, ctx) {
  try {
    const { userId, name, level, body, replyTo } = await writeRoast(row, ctx);
    if (!body) throw new Error('Roast was empty after sanitizing');
    const channel = await ctx.client.channels.fetch(ctx.config.postChannelId);
    const sent = await channel.send(roastMessage(userId, body, name, replyTo));
    await markRoastPosted(ctx.pool, row.id, { userId, body, messageId: sent.id });
    log.info(`Posted ${row.kind} post ${row.id} for ${userId} (sentiment ${level})`);
  } catch (err) {
    const delay = rateLimitDelay(err);
    if (delay !== null) {
      // A rate limit says nothing about the post itself, so it doesn't use up an attempt.
      await deferRoast(ctx.pool, row.id, delay);
      log.warn(`Roast ${row.id} rate-limited by Groq; retrying in ${delay}s`);
      return false;
    }
    await markRoastFailed(ctx.pool, row.id);
    log.warn(`Roast ${row.id} failed (attempt ${row.attempts}): ${err.message}`);
  }
  return true;
}

async function tick(ctx) {
  const planned = await ensureGeneralPlan(ctx.pool, new Date(), (from) => planGeneralRoasts(from));
  if (planned) log.info(`Planned ${planned} general roasts for the coming week`);

  for (let i = 0; i < MAX_POSTS_PER_TICK; i++) {
    const row = await claimDueRoast(ctx.pool);
    if (!row) break;
    if (!(await postRoast(row, ctx))) break;
  }
}

/** Posts due roasts every minute. Returns a function that stops the loop. */
export function startScheduler(ctx) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await tick(ctx);
    } catch (err) {
      log.error('Scheduler tick failed:', err);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(run, TICK_MS);
  run();
  return () => clearInterval(timer);
}
