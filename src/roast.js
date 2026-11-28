export const MAX_ROAST_CHARS = 400;

export const SYSTEM_PROMPT = `You write short, funny roasts for a friend group's Wordle Discord channel.
Rules:
- Roast Wordle performance only. Never mention appearance, identity, or personal life.
- One to three sentences, under ${MAX_ROAST_CHARS} characters.
- Plain text only. No @mentions, no hashtags, no quotes around the roast.
- Use the stats you're given; don't invent numbers.
- Don't reuse jokes from the recent roasts you're shown.`;

function recentBlock(recent) {
  if (recent.length === 0) return '';
  return `\n\nRecent roasts (don't reuse these jokes):\n${recent.map((r) => `- ${r}`).join('\n')}`;
}

export function dailyRoastMessages(name, stats, recent) {
  const lines = [
    `Roast ${name} for yesterday's Wordle (puzzle date ${stats.puzzleDate}).`,
    `Score: ${stats.score}/6, rank ${stats.rank} of ${stats.groupSize} in the group.`,
    `Last 7 scores, oldest first: ${stats.last7.join(', ')}.`,
    `30-day average: ${stats.average30} (X counts as 7).`,
    `Current streak: ${stats.streak} days. Fails this month: ${stats.failsThisMonth}. Personal best: ${stats.personalBest}.`,
  ];
  if (stats.flag) lines.push(`Stands out: ${stats.flag}.`);
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: lines.join('\n') + recentBlock(recent) },
  ];
}

export function generalRoastMessages(name, stats, recent) {
  const dist = Object.entries(stats.distribution)
    .map(([score, n]) => `${score}: ${n}`)
    .join(', ');
  const lines = [
    `Roast ${name} on their entire Wordle record, not any single game.`,
    `Games played: ${stats.gamesPlayed} since ${stats.firstGame}.`,
    `Average: ${stats.average} (X counts as 7). Score distribution: ${dist}.`,
    `Total fails: ${stats.fails}. Best game: ${stats.best}. Worst game: ${stats.worst}.`,
    `Days with the group's best score: ${stats.crowns}. Longest streak: ${stats.longestStreak} days.`,
  ];
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: lines.join('\n') + recentBlock(recent) },
  ];
}

/** Removes anything that could ping someone and caps the length. */
export function sanitizeRoast(text) {
  let out = (text ?? '')
    .replace(/<@[!&]?\d+>|<#\d+>/g, '')
    .replace(/@(everyone|here)/gi, '$1')
    .replace(/@/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (out.length > MAX_ROAST_CHARS) {
    out = `${out.slice(0, MAX_ROAST_CHARS - 1).replace(/\s+\S*$/, '')}…`;
  }
  return out;
}

/**
 * The Discord message for one roast. Only `userId` may be pinged. A placeholder player
 * (a plain name that matched nobody in the server) is named in bold instead.
 */
export function roastMessage(userId, roast, name) {
  if (!/^\d{15,25}$/.test(userId)) {
    return { content: `**${name}** ${roast}`, allowedMentions: { parse: [] } };
  }
  return {
    content: `<@${userId}> ${roast}`,
    allowedMentions: { users: [userId], parse: [] },
  };
}
