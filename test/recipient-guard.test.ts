import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertAllowed, isAllowed, normalizeAddress, RecipientNotAllowedError } from '../src/recipient-guard.ts';

const rules = ['*@resend.dev', 'me@example.com'];

test('normalizes display-name addresses', () => {
  assert.equal(normalizeAddress('Ada <ADA@Resend.dev>'), 'ada@resend.dev');
});

test('allows simulator addresses, including +labels', () => {
  assert.ok(isAllowed('delivered@resend.dev', rules));
  assert.ok(isAllowed('bounced+lab1@resend.dev', rules));
});

test('allows the exact owner address only', () => {
  assert.ok(isAllowed('me@example.com', rules));
  assert.ok(!isAllowed('you@example.com', rules));
});

test('rejects look-alike domains', () => {
  assert.ok(!isAllowed('evil@resend.dev.attacker.com', rules));
  assert.ok(!isAllowed('evil@notresend.dev', rules));
});

test('assertAllowed lists every blocked recipient', () => {
  assert.throws(
    () => assertAllowed(['delivered@resend.dev', 'a@gmail.com', 'b@gmail.com'], rules),
    (err: unknown) => err instanceof RecipientNotAllowedError && err.blocked.length === 2,
  );
});
