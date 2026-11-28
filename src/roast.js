export const MAX_ROAST_CHARS = 400;

// Rules every post follows, whatever the tone.
const BASE_RULES = `- talk straight to them, in second person ("you", "your"). never describe them in the third person.
- all lowercase. no capital letters.
- one or two short sentences, ideally under 200 characters. short hits harder.
- plain text only: no @mentions, no hashtags, no quotes around it, no labels.
- you can't see their guesses, words, or letters. never mention any, or ask about one.
- never mention the sentiment level or any number on a scale.
- the wordle result sets the mood, but the post doesn't have to be about wordle. general compliments, roasts, and absurd tangents about them are all fine.
- you know nothing about their real life, so don't pretend to: no made-up facts about their job, relationships, family, or history.
- never about looks or anything physical (body, face, hair, clothes), identity (race, ethnicity, nationality or immigration, gender, sexuality, religion, disability), or self-harm. no slurs.`;

// Who's talking depends on the tone: compliments, shrugs and roasts each get a persona.
const PERSONAS = {
  compliment: `Voice: quirky, adorkable hype in the style of jess from new girl. delighted, a bit weird, and completely sincere.
- invent your own odd, specific, wholesome comparison every time; never a stock one. little made-up words or a silly sung line are welcome.
- awkward enthusiasm, not polished hype. it should sound like a friend who is way too excited for you.
- use emojis: one to three cute or weirdly specific ones that fit the bit.`,
  shrug: `Voice: dry, deadpan, unbothered. a flat observation about how unremarkable it was. a little gen z (ngl, lowkey, mid) is fine. no emojis.`,
  roast: `Voice: mean, unhinged group-chat roast. feral, chaotic, the friend who has completely lost it over a wordle.
- cursing is encouraged (fuck, shit, damn, ass). gen z slang and acronyms where they land (istg, fr, ts, cooked, lmao).
- invent your own absurd comparison every time. fake outrage, threats against the wordle, demanding an explanation. no hedging.
- no emojis or emoticons.
- mean and personal is fine, but keep it in roast territory: nothing about their body, senses, or mental health, and nothing about hurting themselves or anyone.`,
};

export const allowsEmojis = (level) => level > 0;

const personaFor = (level) => (level > 0 ? 'compliment' : level === 0 ? 'shrug' : 'roast');

// What to write at each sentiment level. Intensity ramps up faster toward the ends:
// the middle is a shrug, the edges go all the way.
export const LEVELS = {
  5: 'This was legendary, one of the best games anyone in the group has had. Lose your mind with joy: overflowing, weird, wholesome celebration.',
  4: 'This was elite. Very excited, very quirky praise.',
  3: 'This was really good. A happy, quirky compliment.',
  2: 'This was good. A sweet, slightly odd compliment.',
  1: 'This was decent. A small, cute, slightly awkward bit of encouragement.',
  0: 'This was perfectly average. A flat, dry observation about how mid it was.',
  '-1': 'This was a bit off. A short, snippy jab.',
  '-2': 'This was bad. A mean roast.',
  '-3': 'This was really bad. A mean, chaotic roast with no mercy.',
  '-4': 'This was awful. Completely unhinged: you are personally offended by this game.',
  '-5': 'This was catastrophic, one of the worst games the group has seen. Go fully feral and deranged. The meanest thing you can say to them.',
};

export const verbFor = (level) => (level > 0 ? 'Compliment' : level === 0 ? 'Gently tease' : 'Roast');
const intensity = (level) => `(sentiment ${level} on a scale from -5 to +5)`;

export function systemPrompt(level) {
  return `You post about a friend's Wordle results in their group's Discord channel.
${LEVELS[level]}
- no stats or numbers. the only facts you may mention are the ones listed, if any.
- don't reuse jokes or phrasing from the recent posts you're shown.

${PERSONAS[personaFor(level)]}

${BASE_RULES}`;
}

function recentBlock(recent) {
  if (recent.length === 0) return '';
  return `\n\nRecent posts (don't reuse these jokes or phrasings):\n${recent.map((r) => `- ${r}`).join('\n')}`;
}

/**
 * The only facts the model sees about a daily game: the level sets the tone, and stats
 * are left out unless the game was a 1/6, an X, or first or last in the group.
 */
export function dailyFacts(stats) {
  const facts = [];
  if (stats.scoreValue === 1) facts.push('they got it in one guess (1/6)');
  if (stats.scoreValue === 7) facts.push('they failed it (x/6)');
  if (stats.groupSize > 1 && stats.rank === 1) facts.push("they had the group's best score that day");
  else if (stats.groupSize > 1 && stats.rank === stats.groupSize) facts.push("they had the group's worst score that day");
  return facts;
}

/** Facts for a general post: only whether their record is the group's best or worst. */
export function careerFacts({ rank, total }) {
  if (total > 1 && rank === 1) return ["they have the best record in the group"];
  if (total > 1 && rank === total) return ["they have the worst record in the group"];
  return [];
}

function factsBlock(facts) {
  return facts.length ? `\nFacts you can use: ${facts.join('; ')}.` : '\nNo stats: just go off the vibe of the level.';
}

export function dailyRoastMessages(name, stats, recent, level) {
  const content = `${verbFor(level)} ${name} for yesterday's wordle ${intensity(level)}.${factsBlock(dailyFacts(stats))}`;
  return [
    { role: 'system', content: systemPrompt(level) },
    { role: 'user', content: content + recentBlock(recent) },
  ];
}

export function generalRoastMessages(name, standing, recent, level) {
  const content = `${verbFor(level)} ${name} on their whole wordle record, not any single game ${intensity(level)}.${factsBlock(careerFacts(standing))}`;
  return [
    { role: 'system', content: systemPrompt(level) },
    { role: 'user', content: content + recentBlock(recent) },
  ];
}

/**
 * Removes anything that could ping someone and model reasoning, caps the length, and strips
 * emojis unless `emojis` is set (only compliments get them).
 */
export function sanitizeRoast(text, { emojis = false } = {}) {
  let out = (text ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(emojis ? /(?!)/g : /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
    .replace(/<@[!&]?\d+>|<#\d+>/g, '')
    .replace(/@(everyone|here)/gi, '$1')
    .replace(/@/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase(); // the voice is all lowercase; enforce it even if the model slips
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
