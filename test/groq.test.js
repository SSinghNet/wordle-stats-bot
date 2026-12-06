import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateLimitDelay } from '../src/groq.js';

const rateLimit = (retryAfter) => ({
  status: 429,
  headers: new Headers(retryAfter === undefined ? {} : { 'retry-after': retryAfter }),
});

test('rateLimitDelay ignores errors that are not rate limits', () => {
  assert.equal(rateLimitDelay(new Error('boom')), null);
  assert.equal(rateLimitDelay({ status: 500 }), null);
  assert.equal(rateLimitDelay(undefined), null);
});

test('rateLimitDelay waits a minute when there is no usable retry-after', () => {
  assert.equal(rateLimitDelay(rateLimit()), 60);
  assert.equal(rateLimitDelay(rateLimit('soon')), 60);
  assert.equal(rateLimitDelay({ status: 429 }), 60);
});

test('rateLimitDelay follows retry-after within one minute to one hour', () => {
  assert.equal(rateLimitDelay(rateLimit('5')), 60);
  assert.equal(rateLimitDelay(rateLimit('90.2')), 91);
  assert.equal(rateLimitDelay(rateLimit('86400')), 3600);
  assert.equal(rateLimitDelay({ status: 429, headers: { 'retry-after': '120' } }), 120);
});
