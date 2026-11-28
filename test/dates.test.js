import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, localDate, periodStart, puzzleDateFor } from '../src/dates.js';

test('localDate uses the given timezone', () => {
  const instant = new Date('2026-03-01T02:00:00Z');
  assert.equal(localDate(instant, 'UTC'), '2026-03-01');
  assert.equal(localDate(instant, 'America/Los_Angeles'), '2026-02-28');
});

test('addDays crosses month and year ends', () => {
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('puzzleDateFor is the day before the local posting date', () => {
  assert.equal(puzzleDateFor(new Date('2026-11-20T14:00:00Z'), 'Europe/London'), '2026-11-19');
});

test('periodStart', () => {
  // 2026-11-28 is a Saturday.
  assert.equal(periodStart('week', '2026-11-28'), '2026-11-23');
  assert.equal(periodStart('week', '2026-11-23'), '2026-11-23'); // Monday
  assert.equal(periodStart('week', '2026-11-29'), '2026-11-23'); // Sunday
  assert.equal(periodStart('month', '2026-11-28'), '2026-11-01');
  assert.equal(periodStart('year', '2026-11-28'), '2026-01-01');
  assert.equal(periodStart('all', '2026-11-28'), '2021-01-01');
  assert.throws(() => periodStart('decade', '2026-11-28'));
});
