//   POST /webhooks/resend
//   POST /password-reset
//   GET  /timeline?email_id=... | ?to=...
//   GET  /health

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { loadConfig, ConfigError } from './config.ts';
import { EventStore } from './event-store.ts';
import { Mailer } from './mailer.ts';
import { RecipientNotAllowedError } from './recipient-guard.ts';
import { WebhookHandler } from './webhook-handler.ts';

const MAX_BODY_BYTES = 1_000_000;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body, null, 2));
}

export function createApp() {
  const config = loadConfig();
  const store = new EventStore(config.dataDir);
  const mailer = new Mailer(config);
  const webhooks = new WebhookHandler(store, config.webhookSecret, config.simulateWebhookOutage);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (req.method === 'POST' && url.pathname === '/webhooks/resend') {
        const rawBody = await readBody(req);
        const result = await webhooks.handle({ rawBody, headers: req.headers });
        console.log(`[webhook] ${result.status} ${JSON.stringify(result.body)}`);
        return send(res, result.status, result.body);
      }

      if (req.method === 'POST' && url.pathname === '/password-reset') {
        const body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        if (typeof body.to !== 'string') return send(res, 400, { error: '"to" is required' });
        const result = await mailer.sendPasswordReset({
          to: body.to,
          firstName: typeof body.firstName === 'string' ? body.firstName : 'there',
          resetUrl: `https://example.com/reset?token=${crypto.randomUUID()}`,
          scenario: typeof body.scenario === 'string' ? body.scenario : 'manual',
        });
        return send(res, result.ok ? 202 : 502, result);
      }

      if (req.method === 'GET' && url.pathname === '/timeline') {
        const emailId = url.searchParams.get('email_id');
        const to = url.searchParams.get('to');
        if (emailId) return send(res, 200, await store.byEmailId(emailId));
        if (to) return send(res, 200, await store.byRecipient(to));
        return send(res, 400, { error: 'pass ?email_id= or ?to=' });
      }

      if (req.method === 'GET' && url.pathname === '/health') {
        return send(res, 200, {
          ok: true,
          dryRun: config.dryRun,
          webhookSecretConfigured: Boolean(config.webhookSecret),
          simulateWebhookOutage: config.simulateWebhookOutage,
          allowedRecipients: config.allowedRecipients,
        });
      }

      return send(res, 404, { error: 'not found' });
    } catch (err) {
      if (err instanceof RecipientNotAllowedError) return send(res, 403, { error: err.message });
      if (err instanceof SyntaxError) return send(res, 400, { error: 'invalid JSON body' });
      console.error('[server] unexpected error', err);
      return send(res, 500, { error: 'internal error' });
    }
  });

  return { server, config };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const { server, config } = createApp();
    server.listen(config.port, () => {
      console.log(`Delivery Lab listening on http://localhost:${config.port}`);
      if (config.dryRun) console.log('DRY_RUN=1: emails are logged, not sent.');
      if (config.simulateWebhookOutage) console.log('SIMULATE_WEBHOOK_OUTAGE=1: webhooks will get 503.');
      if (!config.webhookSecret) console.log('Warning: RESEND_WEBHOOK_SECRET not set; webhooks will be rejected.');
    });
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }
}
