import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_ROAST_CHARS, careerFacts, roastMessage, sanitizeRoast, dailyFacts, dailyRoastMessages } from '../src/roast.js';

test('sanitizeRoast strips anything that could ping', () => {
  const out = sanitizeRoast('"Hey @everyone, <@123> and <@&456> in <#789>: @here nice X."');
  assert.equal(out.includes('@'), false);
  assert.equal(out.includes('<'), false);
  assert.equal(out, 'hey everyone, and in : here nice x.');
});

test('sanitizeRoast caps the length at a word boundary', () => {
  const out = sanitizeRoast('word '.repeat(200));
  assert.ok(out.length <= MAX_ROAST_CHARS);
  assert.ok(out.endsWith('word…'));
});

test('roastMessage pings only its player', () => {
  const id = '111111111111111111';
  assert.deepEqual(roastMessage(id, 'Nice X.', 'Ana'), {
    content: `<@${id}> Nice X.`,
    allowedMentions: { users: [id], parse: [] },
  });
});

test('roastMessage replies to the summary without pinging its author', () => {
  const id = '111111111111111111';
  assert.deepEqual(roastMessage(id, 'Nice X.', 'Ana', '999999999999999999'), {
    content: `<@${id}> Nice X.`,
    allowedMentions: { users: [id], parse: [], repliedUser: false },
    reply: { messageReference: '999999999999999999', failIfNotExists: false },
  });
  assert.deepEqual(roastMessage('name:ana', 'Nice X.', 'ana', '999999999999999999').allowedMentions, {
    parse: [],
    repliedUser: false,
  });
});

test('daily prompts only carry 1/6, X, and first or last place', () => {
  const base = { scoreValue: 4, rank: 3, groupSize: 6 };
  assert.deepEqual(dailyFacts(base), []);
  assert.deepEqual(dailyFacts({ ...base, scoreValue: 1, rank: 1 }), [
    'they got it in one guess (1/6)',
    "they had the group's best score that day",
  ]);
  assert.deepEqual(dailyFacts({ ...base, scoreValue: 7, rank: 6 }), [
    'they failed it (x/6)',
    "they had the group's worst score that day",
  ]);
  assert.deepEqual(dailyFacts({ scoreValue: 3, rank: 1, groupSize: 1 }), []); // alone isn't "first"
  const [, user] = dailyRoastMessages(base, [], 0);
  assert.equal(/\d\/6|average|streak/.test(user.content), false);
});

test('general prompts only say best or worst record', () => {
  assert.deepEqual(careerFacts({ rank: 1, total: 12 }), ['they have the best record in the group']);
  assert.deepEqual(careerFacts({ rank: 12, total: 12 }), ['they have the worst record in the group']);
  assert.deepEqual(careerFacts({ rank: 5, total: 12 }), []);
  assert.deepEqual(careerFacts({ rank: null, total: 12 }), []);
});

test('sanitizeRoast removes emojis and reasoning tags', () => {
  assert.equal(sanitizeRoast('<think>plan</think>you ate that 🎉🐶 ✨ fr 👍🏽'), 'you ate that fr');
});

test('every prompt speaks directly to them; only compliments use emojis', () => {
  const prompt = (level) =>
    dailyRoastMessages({ scoreValue: 4, rank: 2, groupSize: 3 }, [], level)[0].content;
  for (const level of [-5, 0, 5]) assert.match(prompt(level), /second person/);
  assert.match(prompt(-3), /no emojis/);
  assert.match(prompt(0), /no emojis/);
  assert.match(prompt(3), /zero or one emoji/);
});

test('sanitizeRoast keeps emojis only when allowed', () => {
  assert.equal(sanitizeRoast('you ate 🎉', { emojis: true }), 'you ate 🎉');
  assert.equal(sanitizeRoast('you ate 🎉'), 'you ate');
});

test('no prompt uses their name', () => {
  for (const level of [-5, 0, 5]) {
    const [system, user] = dailyRoastMessages({ scoreValue: 4, rank: 2, groupSize: 3 }, [], level);
    assert.match(system.content, /don't use their name/);
    assert.match(user.content, /^\w+( \w+)? them /);
  }
});
