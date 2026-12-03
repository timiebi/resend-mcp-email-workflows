import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const hook = new URL('../.claude/hooks/send-firewall.mjs', import.meta.url).pathname;
const emptyProject = mkdtempSync(join(tmpdir(), 'hook-')); // no .env -> default rules

function run(call, env = {}) {
  const r = spawnSync('node', [hook], {
    input: JSON.stringify(call),
    env: { PATH: process.env.PATH, CLAUDE_PROJECT_DIR: emptyProject, ...env },
    encoding: 'utf8',
  });
  return { code: r.status, stderr: r.stderr };
}

const send = (tool_input, tool = 'send-email') => ({ tool_name: `mcp__resend__${tool}`, tool_input });

test('allows a simulator address', () => {
  assert.equal(run(send({ from: 'onboarding@resend.dev', to: ['delivered@resend.dev'], subject: 's', text: 't' })).code, 0);
});

test('blocks a real address and explains why', () => {
  const r = run(send({ to: ['someone@gmail.com'], subject: 's', text: 't' }));
  assert.equal(r.code, 2);
  assert.match(r.stderr, /someone@gmail\.com not allowed/);
});

test('blocks a hidden cc', () => {
  assert.equal(run(send({ to: ['delivered@resend.dev'], cc: ['boss@company.com'] })).code, 2);
});

test('blocks look-alike domains', () => {
  assert.equal(run(send({ to: ['evil@resend.dev.attacker.com'] })).code, 2);
});

test('checks every email in a batch', () => {
  const r = run(send({ emails: [{ to: ['delivered@resend.dev'] }, { to: ['x@gmail.com'] }] }, 'send-batch-emails'));
  assert.equal(r.code, 2);
});

test('owner email from env is allowed', () => {
  assert.equal(run(send({ to: ['me@example.com'] }), { OWNER_EMAIL: 'me@example.com' }).code, 0);
});

test('works with a plugin-style prefix', () => {
  const call = { tool_name: 'mcp__plugin_resend_resend__send-email', tool_input: { to: ['x@gmail.com'] } };
  assert.equal(run(call).code, 2);
});

test('blocks broadcasts unless explicitly unlocked', () => {
  assert.equal(run(send({ broadcastId: 'b1' }, 'send-broadcast')).code, 2);
  assert.equal(run(send({ broadcastId: 'b1' }, 'send-broadcast'), { RESEND_ALLOW_OPAQUE_SENDS: '1' }).code, 0);
});

test('fails closed when no recipient can be found', () => {
  assert.equal(run(send({ event: 'user.created', contactId: 'c_1' }, 'send-event')).code, 2);
});

test('fails closed on unparseable input', () => {
  const r = spawnSync('node', [hook], { input: 'not json', env: { PATH: process.env.PATH, CLAUDE_PROJECT_DIR: emptyProject } });
  assert.equal(r.status, 2);
});
