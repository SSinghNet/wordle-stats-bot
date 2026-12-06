import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assignNames,
  exactMatches,
  isDiscordId,
  namesOf,
  placeholderForKey,
  placeholderId,
  placeholderOwner,
  snowflakeTime,
} from '../src/names.js';
import { roastMessage } from '../src/roast.js';

test('namesOf collects username, global name and server nickname', () => {
  const user = { username: 'mror3oman', globalName: 'oreo' };
  const member = { nickname: 'mroreoman', displayName: 'mroreoman' };
  assert.deepEqual(namesOf(user, member), ['mror3oman', 'oreo', 'mroreoman', 'mroreoman']);
  assert.deepEqual(namesOf(user, null), ['mror3oman', 'oreo']);
});

test('exactMatches ignores case and markdown escapes, but not partial names', () => {
  const candidates = [
    { id: '1', names: ['kit', 'Kit !!'] },
    { id: '2', names: ['kitten'] },
  ];
  assert.deepEqual(exactMatches(candidates, 'KIT \\!\\!').map((c) => c.id), ['1']);
  assert.deepEqual(exactMatches(candidates, 'kitt'), []);
});

test('placeholder IDs are not Discord IDs', () => {
  assert.equal(placeholderId('Léo \\(fr\\)'), 'name:léo (fr)');
  assert.equal(isDiscordId(placeholderId('x')), false);
  assert.equal(isDiscordId('111111111111111111'), true);
});

test('roastMessage names a placeholder player without pinging anyone', () => {
  assert.deepEqual(roastMessage('name:léo (fr)', 'Nice X.', 'léo (fr)'), {
    content: '**léo (fr)** Nice X.',
    allowedMentions: { parse: [] },
  });
});

const A = '111111111111111111';
const B = '222222222222222222';
const C = '333333333333333333';
const day = (d) => new Date(`2026-${d}T15:00:00Z`);
const seen = (nameKey, userId, d) => ({ nameKey, userId, seenAt: day(d) });

test('assignNames goes by who used a name at the time, not who has it now', () => {
  // A was "muncher" until June, then renamed to "oreoman". B took "muncher" in October.
  const sightings = [
    seen('muncher', A, '05-30'),
    seen('muncher', A, '06-01'),
    seen('oreoman', A, '07-02'),
    seen('oreoman', A, '07-03'),
    seen('muncher', B, '10-10'),
  ];
  assert.deepEqual(assignNames(sightings, ['muncher'], day('06-02')), new Map([['muncher', A]]));
  assert.deepEqual(assignNames(sightings, ['oreoman'], day('07-04')), new Map([['oreoman', A]]));
  assert.deepEqual(assignNames(sightings, ['muncher'], day('10-11')), new Map([['muncher', B]]));
  // Never looks ahead: before any sighting, the name is unknown.
  assert.deepEqual(assignNames(sightings, ['oreoman'], day('06-02')), new Map());
});

test('assignNames prefers the most sightings, and one user gets one name', () => {
  // One stray sighting says C was "kit"; C is seen as "léo" far more often.
  const sightings = [
    seen('kit', B, '11-01'),
    seen('kit', C, '11-02'),
    seen('léo', C, '11-01'),
    seen('léo', C, '11-02'),
  ];
  assert.deepEqual(
    assignNames(sightings, ['kit', 'léo'], day('11-03')),
    new Map([
      ['léo', C],
      ['kit', B],
    ]),
  );
});

test('assignNames skips mentioned users and falls back to older sightings', () => {
  const sightings = [seen('kit', A, '01-01'), seen('kit', B, '11-01')];
  // B is mentioned in the summary, so "kit" must be someone else: A, seen long ago.
  assert.deepEqual(assignNames(sightings, ['kit'], day('11-02'), new Set([B])), new Map([['kit', A]]));
  // Nothing in the last week: the latest earlier sighting wins.
  assert.deepEqual(assignNames(sightings, ['kit'], day('12-20')), new Map([['kit', B]]));
});

test('snowflakeTime reads the creation time from a Discord ID', () => {
  assert.equal(snowflakeTime('175928847299117063').toISOString(), '2016-04-30T11:18:25.796Z');
});

test('placeholderOwner takes the first sighting within a week after the last result', () => {
  const last = new Date('2026-01-10T12:00:00Z');
  const seen = (iso, userId = '123456789012345678') => ({ userId, seenAt: new Date(iso) });
  assert.equal(placeholderOwner(seen('2026-01-11T09:00:00Z'), last), '123456789012345678');
  assert.equal(placeholderOwner(seen('2026-01-17T12:00:00Z'), last), '123456789012345678');
  assert.equal(placeholderOwner(seen('2026-01-17T12:00:01Z'), last), null, 'too late');
  assert.equal(placeholderOwner(seen('2026-01-10T11:00:00Z'), last), null, 'before the result');
  assert.equal(placeholderOwner(seen('2026-01-10T12:00:00Z'), last), null, 'same instant');
  assert.equal(placeholderOwner(seen('2026-01-11T09:00:00Z', 'name:kit'), last), null);
});

test('placeholderForKey matches placeholderId for the same name', () => {
  assert.equal(placeholderForKey('kit !!'), placeholderId('Kit \\!\\!'));
});
