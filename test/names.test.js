import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exactMatches, isDiscordId, namesOf, placeholderId } from '../src/names.js';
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
