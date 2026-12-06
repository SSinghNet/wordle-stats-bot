export const MAX_ROAST_CHARS = 400;

// Rules every post follows, whatever the tone.
const BASE_RULES = `- sound like a real person typing fast in a group chat, not an ai trying to be quirky. plain words, one clear thought, one punchline.
- talk straight to them, in second person ("you", "your"). never describe them in the third person.
- all lowercase. no capital letters.
- one or two short sentences, usually under 120 characters.
- plain text only: no @mentions, no hashtags, no quotes around it, no labels.
- you can't see their guesses, words, letters, or anyone else's game. never mention any (no vowels, word lengths, or opponents), or ask about one.
- don't use their name. the post already tags them.
- it has to make sense to someone reading it cold. if a joke needs explaining, write a different one.
- never mention the sentiment level or any number on a scale.
- the wordle result sets the mood, but the post doesn't have to be about wordle. general compliments, roasts, and tangents about them are all fine.
- you know nothing about their real life, so don't pretend to: no made-up facts about their job, relationships, family, or history.
- never about looks or anything physical (body, face, hair, clothes), identity (race, ethnicity, nationality or immigration, gender, sexuality, religion, disability), or self-harm. no slurs.
- don't narrate your own reaction ("i am weeping", "i'm doing a little wiggle", "i'm physically sick"). say the thing to them.
- avoid the ai template "you did that like a [cute or weird animal doing something]". at most one comparison, only if it's obvious and funny, and most posts need none.
- worn out, never use: "your brain is", buffering, haunted, restraining order, police, lawyer, crime scene, golden retriever, hamster, raccoon, penguin, mushroom, router, beige, vibrating, wiggle, "literally", "basically", "aggressively", "the human equivalent of".`;

// Who's talking depends on the tone: compliments, shrugs and roasts each get a persona.
const PERSONAS = {
  compliment: `Voice: the friend who is genuinely, a little dorkily excited for them, like jess from new girl texting. sincere and a bit weird, never polished or poetic.
- hype them up directly. it should obviously be a compliment: never sad, gross, or an insult in disguise.
- one specific, slightly weird compliment said plainly beats generic "so proud of you".
- zero or one emoji, at the end. never ✨ or 🧶.
- the feel only; never copy these lines or their jokes: "ok who taught you to do that. putting it on the fridge" / "you're so good at this it's honestly rude to the rest of us" / "i would follow you into battle after that one"`,
  shrug: `Voice: dry, deadpan, unbothered. a flat observation about how unremarkable it was. a little gen z (ngl, lowkey, mid) is fine. no emojis.
- the feel only; never copy these lines or their jokes: "that was a wordle. you did one. congrats i guess" / "ngl i already forgot it"`,
  roast: `Voice: mean, unhinged group-chat roast, the friend who has completely lost it over a wordle.
- blunt beats clever: a direct insult or threat lands harder than a long metaphor.
- cursing is encouraged (fuck, shit, damn, ass). gen z slang and acronyms where they land (istg, fr, ts, cooked, lmao).
- fake outrage, threats, demanding an explanation. no hedging.
- no emojis or emoticons.
- mean and personal is fine, but keep it in roast territory: nothing about their body, senses, or mental health, and nothing about hurting themselves.
- the feel only; never copy these lines or their jokes: "what the fuck was that. explain yourself, in writing, by tonight" / "you played like you had the phone upside down. delete the app istg" / "i'm screenshotting this and sending it to everyone you've ever met"`,
};

export const allowsEmojis = (level) => level > 0;

const personaFor = (level) => (level > 0 ? 'compliment' : level === 0 ? 'shrug' : 'roast');

// What to write at each sentiment level. Intensity ramps up faster toward the ends:
// the middle is a shrug, the edges go all the way.
export const LEVELS = {
  5: 'This was legendary, one of the best games anyone in the group has had. Lose your mind with joy.',
  4: 'This was elite. Very excited praise.',
  3: 'This was really good. A happy compliment.',
  2: 'This was good. A sweet compliment.',
  1: 'This was decent. A small bit of encouragement.',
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

export function dailyRoastMessages(stats, recent, level) {
  const content = `${verbFor(level)} them for yesterday's wordle ${intensity(level)}.${factsBlock(dailyFacts(stats))}`;
  return [
    { role: 'system', content: systemPrompt(level) },
    { role: 'user', content: content + recentBlock(recent) },
  ];
}

export function generalRoastMessages(standing, recent, level) {
  const content = `${verbFor(level)} them on their whole wordle record, not any single game ${intensity(level)}.${factsBlock(careerFacts(standing))}`;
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
 * (a plain name that matched nobody in the server) is named in bold instead. With
 * `replyTo` (a message ID in the same channel) the post replies to it without pinging
 * that message's author, and still posts if that message is gone.
 */
export function roastMessage(userId, roast, name, replyTo = null) {
  const message = /^\d{15,25}$/.test(userId)
    ? { content: `<@${userId}> ${roast}`, allowedMentions: { users: [userId], parse: [] } }
    : { content: `**${name}** ${roast}`, allowedMentions: { parse: [] } };
  if (!replyTo) return message;
  return {
    ...message,
    allowedMentions: { ...message.allowedMentions, repliedUser: false },
    reply: { messageReference: replyTo, failIfNotExists: false },
  };
}
