import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Webhook } from 'standardwebhooks';
import { EventStore } from '../src/event-store.ts';
import { WebhookHandler } from '../src/webhook-handler.ts';

const secret = 'whsec_' + Buffer.from('delivery-lab-test-secret-32-bytes!').toString('base64');

function signed(body: object, id = 'msg_' + Math.random().toString(36).slice(2)) {
  const rawBody = JSON.stringify(body);
  const timestamp = new Date();
  const signature = new Webhook(secret).sign(id, timestamp, rawBody);
  return {
    rawBody,
    headers: { 'svix-id': id, 'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)), 'svix-signature': signature },
  };
}

const bounced = {
  type: 'email.bounced',
  created_at: '2026-11-20T10:00:00.000Z',
  data: {
    email_id: 'em_123',
    to: ['bounced+lab@resend.dev'],
    subject: 'Reset your password',
    tags: { flow: 'password_reset' },
    bounce: { message: '550 5.1.1 Unknown User', type: 'Permanent', subType: 'General' },
  },
};

async function setup(outage = false) {
  const store = new EventStore(await mkdtemp(join(tmpdir(), 'lab-')));
  return { store, handler: new WebhookHandler(store, secret, outage) };
}

test('accepts a correctly signed event and stores it', async () => {
  const { store, handler } = await setup();
  const res = await handler.handle(signed(bounced));
  assert.equal(res.status, 200);
  const events = await store.byEmailId('em_123');
  assert.equal(events.length, 1);
  assert.equal(events[0]?.type, 'email.bounced');
});

test('rejects a tampered body', async () => {
  const { handler } = await setup();
  const req = signed(bounced);
  req.rawBody = req.rawBody.replace('bounced+lab', 'delivered+lab');
  assert.equal((await handler.handle(req)).status, 400);
});

test('rejects missing signature headers', async () => {
  const { handler } = await setup();
  assert.equal((await handler.handle({ rawBody: JSON.stringify(bounced), headers: {} })).status, 400);
});

test('a replayed delivery (same id) is acknowledged but stored once', async () => {
  const { store, handler } = await setup();
  const req = signed(bounced, 'msg_fixed');
  assert.equal((await handler.handle(req)).status, 200);
  const second = await handler.handle(req);
  assert.equal(second.status, 200);
  assert.equal(second.body.duplicate, true);
  assert.equal((await store.all()).length, 1);
});

test('simulated outage returns 503 and stores nothing', async () => {
  const { store, handler } = await setup(true);
  assert.equal((await handler.handle(signed(bounced))).status, 503);
  assert.equal((await store.all()).length, 0);
});
