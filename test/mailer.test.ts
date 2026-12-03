import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.ts';
import { Mailer, type EmailClient } from '../src/mailer.ts';
import { RecipientNotAllowedError } from '../src/recipient-guard.ts';

function fakeClient(response: unknown = { data: { id: 'em_fake' }, error: null }) {
  const calls: unknown[][] = [];
  const client = { emails: { send: async (...args: unknown[]) => (calls.push(args), response) } } as unknown as EmailClient;
  return { client, calls };
}

const input = { to: 'delivered@resend.dev', firstName: 'Ada', resetUrl: 'https://example.com/r', scenario: 'unit test!' };

test('blocks non-allowlisted recipients before calling Resend', async () => {
  const { client, calls } = fakeClient();
  const mailer = new Mailer(loadConfig({ RESEND_API_KEY: 're_x' }), client);
  await assert.rejects(mailer.sendPasswordReset({ ...input, to: 'someone@gmail.com' }), RecipientNotAllowedError);
  assert.equal(calls.length, 0);
});

test('uses the published template when configured, with sanitized tags', async () => {
  const { client, calls } = fakeClient();
  const mailer = new Mailer(loadConfig({ RESEND_API_KEY: 're_x', PASSWORD_RESET_TEMPLATE_ID: 'tpl_1' }), client);
  const res = await mailer.sendPasswordReset({ ...input, idempotencyKey: 'k1' });
  assert.deepEqual(res, { ok: true, id: 'em_fake', dryRun: false });
  const [payload, options] = calls[0] as [Record<string, any>, Record<string, string>];
  assert.deepEqual(payload.template, { id: 'tpl_1', variables: { USER_NAME: 'Ada', RESET_URL: 'https://example.com/r' } });
  assert.equal(payload.html, undefined);
  assert.deepEqual(payload.tags[1], { name: 'scenario', value: 'unit_test_' });
  assert.deepEqual(options, { idempotencyKey: 'k1' });
});

test('falls back to inline html + text without a template', async () => {
  const { client, calls } = fakeClient();
  const mailer = new Mailer(loadConfig({ RESEND_API_KEY: 're_x' }), client);
  await mailer.sendPasswordReset(input);
  const [payload] = calls[0] as [Record<string, any>];
  assert.ok(payload.html.includes('Reset your password'));
  assert.ok(payload.text.includes('https://example.com/r'));
});

test('returns Resend errors instead of throwing', async () => {
  const { client } = fakeClient({ data: null, error: { name: 'validation_error', message: 'nope', statusCode: 403 } });
  const mailer = new Mailer(loadConfig({ RESEND_API_KEY: 're_x' }), client);
  assert.deepEqual(await mailer.sendPasswordReset(input), { ok: false, error: 'validation_error: nope', statusCode: 403 });
});

test('dry run never calls Resend', async () => {
  const { client, calls } = fakeClient();
  const mailer = new Mailer(loadConfig({ DRY_RUN: '1' }), client);
  const res = await mailer.sendPasswordReset(input);
  assert.equal(res.ok && res.dryRun, true);
  assert.equal(calls.length, 0);
});
