import { Resend } from 'resend';
import type { EventStore, StoredEvent } from './event-store.ts';

export interface WebhookRequest {
  rawBody: string;
  headers: Record<string, string | string[] | undefined>;
}

export interface WebhookResponse {
  status: number;
  body: Record<string, unknown>;
}

const header = (h: WebhookRequest['headers'], ...names: string[]): string | undefined => {
  for (const name of names) {
    const v = h[name.toLowerCase()];
    if (typeof v === 'string' && v) return v;
    if (Array.isArray(v) && v[0]) return v[0];
  }
  return undefined;
};

export class WebhookHandler {
  private readonly resend = new Resend('re_not_needed_for_verification');

  constructor(
    private readonly store: EventStore,
    private readonly secret: string | undefined,
    private readonly simulateOutage = false,
  ) {}

  async handle(req: WebhookRequest): Promise<WebhookResponse> {
    if (this.simulateOutage) {
      return { status: 503, body: { error: 'simulated outage (SIMULATE_WEBHOOK_OUTAGE=1)' } };
    }
    if (!this.secret) {
      return { status: 500, body: { error: 'RESEND_WEBHOOK_SECRET is not configured' } };
    }

    const id = header(req.headers, 'svix-id', 'webhook-id');
    const timestamp = header(req.headers, 'svix-timestamp', 'webhook-timestamp');
    const signature = header(req.headers, 'svix-signature', 'webhook-signature');
    if (!id || !timestamp || !signature) {
      return { status: 400, body: { error: 'missing signature headers' } };
    }

    let event: { type: string; created_at: string; data?: Record<string, unknown> };
    try {
      // Must verify the raw body, not re-serialised JSON.
      event = this.resend.webhooks.verify({
        payload: req.rawBody,
        headers: { id, timestamp, signature },
        webhookSecret: this.secret,
      }) as unknown as typeof event;
    } catch {
      return { status: 400, body: { error: 'invalid signature' } };
    }

    const data = event.data ?? {};
    const stored: StoredEvent = {
      deliveryId: id,
      type: event.type,
      createdAt: event.created_at,
      receivedAt: new Date().toISOString(),
      emailId: typeof data.email_id === 'string' ? data.email_id : undefined,
      to: Array.isArray(data.to) ? data.to.map(String) : [],
      subject: typeof data.subject === 'string' ? data.subject : undefined,
      tags: isRecord(data.tags) ? (data.tags as Record<string, string>) : undefined,
      detail: data.bounce ?? data.failed ?? data.suppressed ?? undefined,
    };

    const isNew = await this.store.add(stored);
    // 200 for duplicates too, so Resend stops retrying.
    return { status: 200, body: { received: true, duplicate: !isNew } };
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
